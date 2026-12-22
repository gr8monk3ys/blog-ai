import { useState } from 'react';
import { useUnsavedChangesWarning } from '../hooks/useUnsavedChangesWarning';
import { Disclosure, Dialog, Transition } from '@headlessui/react';
import { ChevronUpIcon, PencilIcon } from '@heroicons/react/24/outline';
import { Fragment } from 'react';
import { Book } from '../types/book';
import { useToast } from '../hooks/useToast';
import { API_ENDPOINTS, getDefaultHeaders } from '../lib/api';

interface BookEditorProps {
  book: Book;
  filePath: string;
  onSave: (updatedBook: Book) => void;
}

function useBookEditorView({ book, filePath, onSave }: BookEditorProps) {
  const { showToast, ToastComponent } = useToast();
  const [editingBook, setEditingBook] = useState<Book>({ ...book });
  // Edits live in state until "Save"; warn before they are lost.
  const [isDirty, setIsDirty] = useState(false);
  const updateEditingBook: typeof setEditingBook = (next) => {
    setIsDirty(true);
    setEditingBook(next);
  };
  useUnsavedChangesWarning(isDirty);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingTags, setIsEditingTags] = useState(false);
  const [isEditingChapter, setIsEditingChapter] = useState<number | null>(null);
  const [isEditingTopic, setIsEditingTopic] = useState<{ chapterIndex: number; topicIndex: number } | null>(null);
  const [newTag, setNewTag] = useState('');

  const handleSaveBook = async () => {
    try {
      const response = await fetch(API_ENDPOINTS.saveBook, {
        method: 'POST',
        headers: await getDefaultHeaders(),
        body: JSON.stringify({
          file_path: filePath,
          book: editingBook,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save book');
      }

      setIsDirty(false);
      onSave(editingBook);
      showToast({
        message: 'Book saved successfully!',
        variant: 'success',
      });
    } catch (error) {
      console.error('Error saving book:', error);
      showToast({
        message: 'Failed to save book. Please try again.',
        variant: 'error',
      });
    }
  };

  const handleAddTag = () => {
    const trimmedTag = newTag.trim();
    if (trimmedTag === '') return;
    
    const updatedBook = { ...editingBook };
    const existingTags = new Set(updatedBook.tags || []);
    if (existingTags.has(trimmedTag)) return;
    updatedBook.tags = [...existingTags, trimmedTag];
    updateEditingBook(updatedBook);
    setNewTag('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const updatedBook = { ...editingBook };
    updatedBook.tags = (updatedBook.tags || []).filter((tag) => tag !== tagToRemove);
    updateEditingBook(updatedBook);
  };

  const handleUpdateChapterTitle = (chapterIndex: number, newTitle: string) => {
    const updatedBook = { ...editingBook };
    if (updatedBook.chapters[chapterIndex]) {
      updatedBook.chapters[chapterIndex].title = newTitle;
      updateEditingBook(updatedBook);
    }
    setIsEditingChapter(null);
  };

  const handleUpdateTopicContent = (chapterIndex: number, topicIndex: number, newContent: string) => {
    const updatedBook = { ...editingBook };
    if (updatedBook.chapters[chapterIndex]?.topics[topicIndex]) {
      updatedBook.chapters[chapterIndex].topics[topicIndex].content = newContent;
      updateEditingBook(updatedBook);
    }
    setIsEditingTopic(null);
  };

  return (
    <div className="mt-8">
      {/* Toast notifications */}
      <ToastComponent />

      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center">
          {isEditingTitle ? (
            <div className="flex items-center">
              <input
                name="title"
                autoComplete="off"
                type="text"
                value={editingBook.title}
                onChange={(e) => {
                  const title = e.target.value
                  updateEditingBook((prev) => ({ ...prev, title }))
                }}
                className="input-field rounded-xs px-3 text-base h-11"
              />
              <button
                onClick={() => setIsEditingTitle(false)}
                className="ml-2 text-foreground hover:text-foreground"
              >
                Save
              </button>
            </div>
          ) : (
            <h1 className="text-3xl font-bold text-foreground flex items-center">
              {editingBook.title}
              <button
                aria-label="Edit book title"
                onClick={() => setIsEditingTitle(true)}
                className="ml-2 text-muted-foreground hover:text-foreground"
              >
                <PencilIcon aria-hidden="true" className="h-5 w-5" />
              </button>
            </h1>
          )}
        </div>
        <button
          onClick={handleSaveBook}
          className="cta-primary px-4 py-2 rounded-xs"
        >
          Save Book
        </button>
      </div>

      <div className="mb-4">
        <div className="flex items-center mb-2">
          <span className="text-sm text-muted-foreground mr-2">Tags:</span>
          <button
            aria-label={isEditingTags ? "Done editing tags" : "Edit tags"}
            onClick={() => setIsEditingTags(!isEditingTags)}
            className="text-muted-foreground hover:text-foreground"
          >
            <PencilIcon aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        
        <div className="flex flex-wrap">
          {Array.from(new Set(editingBook.tags || [])).map((tag) => (
            <span key={tag} className="inline-flex items-center bg-border rounded-xs px-3 py-1 text-sm font-semibold text-foreground mr-2 mb-2">
              {tag}
              {isEditingTags && (
                <button
                  aria-label={`Remove tag ${tag}`}
                  onClick={() => handleRemoveTag(tag)}
                  className="ml-1 text-muted-foreground hover:text-destructive"
                >
                  &times;
                </button>
              )}
            </span>
          ))}
          
          {isEditingTags && (
            <div className="flex items-center">
              <input
                name="newTag"
                autoComplete="off"
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                className="input-field rounded-xs px-3 text-base h-11"
                placeholder="Add tag…"
              />
              <button
                onClick={handleAddTag}
                className="cta-primary rounded-r px-2 py-1 text-sm"
              >
                Add
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {editingBook.chapters.map((chapter, chapterIndex) => (
          <Disclosure key={chapter.number} defaultOpen={chapterIndex === 0}>
            {({ open }) => (
              <>
                {/* The edit button sits beside the disclosure button, not inside
                    it: interactive elements must not be nested. */}
                <div className="flex items-center gap-2">
                  <Disclosure.Button className="flex min-w-0 flex-1 justify-between px-4 py-2 text-lg font-medium text-left text-foreground bg-accent rounded-xs hover:bg-accent">
                    <span className="min-w-0 wrap-break-word">{chapter.title}</span>
                    <ChevronUpIcon aria-hidden="true"
                      className={`${
                        open ? 'transform rotate-180' : ''
                      } w-5 h-5 shrink-0 text-primary`}
                    />
                  </Disclosure.Button>
                  <button
                    type="button"
                    onClick={() => setIsEditingChapter(chapterIndex)}
                    className="rounded-xs p-1 text-muted-foreground hover:text-foreground"
                    aria-label={`Edit chapter title: ${chapter.title}`}
                  >
                    <PencilIcon aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
                <Disclosure.Panel className="px-4 pt-4 pb-2 text-muted-foreground">
                  {chapter.topics.map((topic, topicIndex) => (
                    <div key={topicIndex} className="mb-6">
                      <div className="flex items-center mb-2">
                        <h3 className="text-lg font-medium text-foreground">{topic.title}</h3>
                        <button
                          type="button"
                          onClick={() => setIsEditingTopic({ chapterIndex, topicIndex })}
                          className="ml-2 text-muted-foreground hover:text-foreground"
                          aria-label={`Edit topic: ${topic.title}`}
                        >
                          <PencilIcon aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="prose prose-indigo dark:prose-invert">{topic.content}</div>
                    </div>
                  ))}
                </Disclosure.Panel>
              </>
            )}
          </Disclosure>
        ))}
      </div>

      {/* Chapter Title Edit Modal */}
      <Transition appear show={isEditingChapter !== null} as={Fragment}>
        <Dialog as="div" className="relative z-10" onClose={() => setIsEditingChapter(null)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 overlay-scrim" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto overscroll-contain">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-xs bg-card p-6 text-left align-middle transition">
                  <Dialog.Title
                    as="h3"
                    className="text-lg font-medium leading-6 text-foreground"
                  >
                    Edit Chapter Title
                  </Dialog.Title>
                  <div className="mt-2">
                    <input
                      name="title"
                      autoComplete="off"
                      type="text"
                      value={isEditingChapter !== null ? editingBook.chapters[isEditingChapter]?.title ?? '' : ''}
                      onChange={(e) => {
                        if (isEditingChapter !== null) {
                          const chapter = editingBook.chapters[isEditingChapter];
                          if (chapter) {
                            const updatedBook = { ...editingBook };
                            updatedBook.chapters[isEditingChapter] = { ...chapter, title: e.target.value };
                            updateEditingBook(updatedBook);
                          }
                        }
                      }}
                      className="input-field w-full rounded-xs px-3 text-base h-11"
                    />
                  </div>

                  <div className="mt-4 flex justify-end space-x-2">
                    <button
                      type="button"
                      className="inline-flex justify-center rounded-xs border border-transparent bg-border px-4 py-2 text-sm font-medium text-foreground hover:bg-border"
                      onClick={() => setIsEditingChapter(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="cta-primary rounded-xs px-4 py-2 text-sm"
                      onClick={() => {
                        if (isEditingChapter !== null && editingBook.chapters[isEditingChapter]) {
                          handleUpdateChapterTitle(
                            isEditingChapter,
                            editingBook.chapters[isEditingChapter].title
                          );
                        }
                      }}
                    >
                      Save
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Topic Content Edit Modal */}
      <Transition appear show={isEditingTopic !== null} as={Fragment}>
        <Dialog as="div" className="relative z-10" onClose={() => setIsEditingTopic(null)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 overlay-scrim" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto overscroll-contain">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-2xl transform overflow-hidden rounded-xs bg-card p-6 text-left align-middle transition">
                  <Dialog.Title
                    as="h3"
                    className="text-lg font-medium leading-6 text-foreground"
                  >
                    Edit Content
                  </Dialog.Title>
                  <div className="mt-2">
                    {isEditingTopic && (() => {
                      const chapter = editingBook.chapters[isEditingTopic.chapterIndex];
                      const topic = chapter?.topics[isEditingTopic.topicIndex];
                      if (!topic) return null;
                      return (
                        <>
                          <h4 className="text-md font-medium text-foreground mb-2">
                            {topic.title}
                          </h4>
                          <textarea
                            name="content"
                            autoComplete="off"
                            value={topic.content}
                            onChange={(e) => {
                              const updatedBook = { ...editingBook };
                              const chapterToUpdate = updatedBook.chapters[isEditingTopic.chapterIndex];
                              const topicToUpdate = chapterToUpdate?.topics[isEditingTopic.topicIndex];
                              if (topicToUpdate) {
                                topicToUpdate.content = e.target.value;
                                updateEditingBook(updatedBook);
                              }
                            }}
                            className="input-field w-full rounded-xs px-3 text-base py-2.5"
                            rows={10}
                          />
                        </>
                      );
                    })()}
                  </div>

                  <div className="mt-4 flex justify-end space-x-2">
                    <button
                      type="button"
                      className="inline-flex justify-center rounded-xs border border-transparent bg-border px-4 py-2 text-sm font-medium text-foreground hover:bg-border"
                      onClick={() => setIsEditingTopic(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="cta-primary rounded-xs px-4 py-2 text-sm"
                      onClick={() => {
                        if (isEditingTopic) {
                          const chapter = editingBook.chapters[isEditingTopic.chapterIndex];
                          const topic = chapter?.topics[isEditingTopic.topicIndex];
                          if (topic) {
                            handleUpdateTopicContent(
                              isEditingTopic.chapterIndex,
                              isEditingTopic.topicIndex,
                              topic.content
                            );
                          }
                        }
                      }}
                    >
                      Save
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      <div className="mt-6 p-4 bg-muted rounded-xs">
        <p className="text-sm text-muted-foreground">
          Your book is being edited from: <br />
          <code className="bg-border px-2 py-1 rounded-xs">{filePath}</code>
        </p>
      </div>
    </div>
  );
}

export default function BookEditor(props: BookEditorProps) {
  return useBookEditorView(props)
}
