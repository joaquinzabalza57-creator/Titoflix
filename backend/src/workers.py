import dramatiq
from dramatiq.brokers.redis import RedisBroker
from src.config import settings
dramatiq.set_broker(RedisBroker(url=settings.REDIS_URL))

@dramatiq.actor(queue_name="media", max_retries=3)
def health_job():
    return None
