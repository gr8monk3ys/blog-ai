"""The API holds three tier tables; prices, limits and names must not drift apart."""

from src.types.payments import PRICING_TIERS
from src.types.usage import TIER_CONFIGS, SubscriptionTier
from src.usage.limiter import TIER_CONFIGS as LIMITER_CONFIGS, UsageTier


def test_every_tier_table_states_the_same_price_limit_and_name():
    for tier in SubscriptionTier:
        pricing = PRICING_TIERS[tier]
        usage = TIER_CONFIGS[tier]
        limiter = LIMITER_CONFIGS[UsageTier(tier.value)]
        assert pricing.name == usage.name == limiter.name, tier
        assert pricing.generations_per_month == usage.monthly_limit == limiter.monthly_limit, tier
        assert pricing.price_monthly == round(usage.price_monthly * 100) == round(limiter.price_monthly * 100), tier
        assert pricing.price_yearly == round(usage.price_yearly * 100) == round(limiter.price_yearly * 100), tier
        assert usage.daily_limit == limiter.daily_limit, tier
