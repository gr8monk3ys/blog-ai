"""
Chat conversations belong to the user who started them. Alice owns
`alice-chat`; bob tries to read, append to (message and stream) and delete it
and gets 404, so he cannot tell the ID exists. Alice still can.
"""

import asyncio
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("DEV_API_KEY", "test-key")
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")
os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("OPENAI_API_KEY", "sk-test-mock-key-for-unit-tests-only")

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient

from src.chat.chat_engine import ChatContext, ChatResponse, MessageRole
from src.chat.conversation_store import (
    InMemoryConversationStore,
    RedisConversationStore,
)
from src.text_generation.streaming import StreamEvent, StreamEventType


async def _fake_process_message(user_message, context, **_kwargs):
    context.add_message(MessageRole.USER, user_message)
    context.add_message(MessageRole.ASSISTANT, "reply")
    return ChatResponse(message="reply")


async def _fake_stream(*_args, **_kwargs):
    yield StreamEvent(type=StreamEventType.TOKEN, content="streamed")
    yield StreamEvent(type=StreamEventType.END)


class ChatOwnershipTestCase(unittest.TestCase):
    def setUp(self):
        import app.routes.chat as chat_routes
        from server import app

        # Other test modules re-import app.auth, so override the dependency
        # objects the chat routes were declared with, not a fresh import.
        chat_globals = vars(chat_routes)

        self.store = InMemoryConversationStore()
        self.app = app
        self.user = "alice"
        app.dependency_overrides[chat_globals["require_quota"]] = lambda: self.user
        app.dependency_overrides[chat_globals["verify_api_key"]] = lambda: self.user
        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})

        engine = MagicMock()
        engine.process_message = AsyncMock(side_effect=_fake_process_message)
        engine.detect_intent.return_value = SimpleNamespace(value="question")
        engine._generate_suggestions.return_value = []
        engine._provider_type = "openai"
        self.engine = engine

        self.patches = [
            patch.dict(
                chat_globals,
                {
                    "_conversation_store": self.store,
                    "_get_chat_engine": lambda: engine,
                    "increment_usage_for_operation": AsyncMock(),
                    "create_provider_from_env": MagicMock(),
                    "stream_text": _fake_stream,
                },
            )
        ]
        for p in self.patches:
            p.start()

        # Alice starts a conversation through the API.
        resp = self._message("alice-chat", "hello from alice")
        self.assertEqual(resp.status_code, 200)
        self.engine.process_message.reset_mock()
        self.user = "bob"

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.app.dependency_overrides.clear()

    def _message(self, conversation_id, text="hi"):
        return self.client.post(
            "/chat/message", json={"message": text, "conversation_id": conversation_id}
        )

    def _stream(self, conversation_id, text="hi"):
        return self.client.post(
            "/chat/message/stream", json={"message": text, "conversation_id": conversation_id}
        )

    def _alice_messages(self):
        context = asyncio.run(self.store.get_context("alice-chat"))
        return [m.content for m in context.messages]


class TestChatConversationOwnership(ChatOwnershipTestCase):
    def test_other_user_cannot_read_conversation(self):
        resp = self.client.get("/chat/conversations/alice-chat")
        self.assertEqual(resp.status_code, 404)
        self.assertNotIn("hello from alice", resp.text)

    def test_other_user_cannot_append_message(self):
        resp = self._message("alice-chat", "from bob")
        self.assertEqual(resp.status_code, 404)
        self.engine.process_message.assert_not_called()
        self.assertNotIn("from bob", self._alice_messages())

    def test_other_user_cannot_append_via_stream(self):
        resp = self._stream("alice-chat", "from bob")
        self.assertEqual(resp.status_code, 404)
        self.assertNotIn("from bob", self._alice_messages())

    def test_other_user_cannot_delete_conversation(self):
        resp = self.client.delete("/chat/conversations/alice-chat")
        self.assertEqual(resp.status_code, 404)
        self.assertIsNotNone(asyncio.run(self.store.get_context("alice-chat")))

    def test_owner_keeps_full_access(self):
        self.user = "alice"
        self.assertEqual(self._message("alice-chat", "second").status_code, 200)
        self.assertEqual(self._stream("alice-chat", "third").status_code, 200)
        resp = self.client.get("/chat/conversations/alice-chat")
        self.assertEqual(resp.status_code, 200)
        contents = [m["content"] for m in resp.json()["messages"]]
        self.assertIn("hello from alice", contents)
        self.assertIn("third", contents)
        self.assertEqual(self.client.delete("/chat/conversations/alice-chat").status_code, 200)

    def test_conversation_started_by_message_is_listed_for_owner_only(self):
        self.user = "alice"
        listed = self.client.get("/chat/conversations").json()["conversations"]
        self.assertEqual([c["conversation_id"] for c in listed], ["alice-chat"])
        self.user = "bob"
        self.assertEqual(self.client.get("/chat/conversations").json()["conversations"], [])

    def test_conversation_started_by_stream_is_owned_by_caller(self):
        resp = self._stream("bob-chat", "bob starts")
        self.assertEqual(resp.status_code, 200)
        listed = self.client.get("/chat/conversations").json()["conversations"]
        self.assertEqual([c["conversation_id"] for c in listed], ["bob-chat"])
        self.user = "alice"
        self.assertEqual(self.client.get("/chat/conversations/bob-chat").status_code, 404)

    def test_conversation_without_owner_is_denied(self):
        asyncio.run(self.store.save_context("orphan", ChatContext()))
        self.assertEqual(self.client.get("/chat/conversations/orphan").status_code, 404)
        self.assertEqual(self._message("orphan").status_code, 404)
        self.assertEqual(self.client.delete("/chat/conversations/orphan").status_code, 404)


class _FakeRedis:
    def __init__(self):
        self.kv = {}
        self.zsets = {}

    async def get(self, key):
        return self.kv.get(key)

    async def set(self, key, value, ex=None):
        self.kv[key] = value

    async def delete(self, key):
        return 1 if self.kv.pop(key, None) is not None else 0

    async def zadd(self, key, mapping):
        self.zsets.setdefault(key, {}).update(mapping)

    async def zrevrange(self, key, start, end, withscores=False):
        items = sorted(self.zsets.get(key, {}).items(), key=lambda kv: kv[1], reverse=True)
        return items[start : end + 1]


class TestRedisChatOwner(unittest.TestCase):
    def setUp(self):
        self.store = RedisConversationStore.__new__(RedisConversationStore)
        self.store._ttl = 60
        self.store._redis = _FakeRedis()

    def test_save_context_records_owner_and_lists_it(self):
        async def run():
            await self.store.save_context("c1", ChatContext(), user_id="alice")
            await self.store.save_context("c1", ChatContext(), user_id="bob")
            return (
                await self.store.get_owner("c1"),
                await self.store.list_conversations("alice"),
                await self.store.list_conversations("bob"),
                await self.store.get_owner("missing"),
            )

        owner, alice_list, bob_list, missing = asyncio.run(run())
        self.assertEqual(owner, "alice")
        self.assertEqual([c["conversation_id"] for c in alice_list], ["c1"])
        self.assertEqual(bob_list, [])
        self.assertIsNone(missing)


class TestInMemoryChatOwner(unittest.TestCase):
    def test_save_context_records_owner_once(self):
        store = InMemoryConversationStore()

        async def run():
            await store.save_context("c1", ChatContext(), user_id="alice")
            await store.save_context("c1", ChatContext(), user_id="bob")
            return await store.get_owner("c1"), await store.get_owner("missing")

        self.assertEqual(asyncio.run(run()), ("alice", None))


if __name__ == "__main__":
    unittest.main()
