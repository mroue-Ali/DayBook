import threading
from collections.abc import Callable
from dataclasses import dataclass


@dataclass
class _Entry:
    failures: int = 0
    last_failure: float = 0.0


class LoginThrottle:
    """Slows down password guessing per address: five free tries, then 30 s, doubling to 15 min.

    In memory, which is fine for one process and one user. There is deliberately no lock on
    the account itself, since that would let any stranger keep the owner out.
    """

    FREE_ATTEMPTS = 5
    BASE_DELAY = 30.0
    MAX_DELAY = 900.0
    FORGET_AFTER = 3600.0

    def __init__(self, clock: Callable[[], float]) -> None:
        self._clock = clock
        self._entries: dict[str, _Entry] = {}
        self._lock = threading.Lock()

    def retry_after(self, key: str) -> float:
        """Seconds until `key` may try again; 0 when allowed now."""
        with self._lock:
            entry = self._entries.get(key)
            if entry is None or entry.failures < self.FREE_ATTEMPTS:
                return 0.0
            doublings = min(entry.failures - self.FREE_ATTEMPTS, 10)
            delay = min(self.BASE_DELAY * 2.0**doublings, self.MAX_DELAY)
            return max(0.0, entry.last_failure + delay - self._clock())

    def record_failure(self, key: str) -> None:
        now = self._clock()
        with self._lock:
            # Forget old addresses here, so the table can't grow forever.
            for stale in [
                k for k, e in self._entries.items() if now - e.last_failure > self.FORGET_AFTER
            ]:
                del self._entries[stale]
            entry = self._entries.setdefault(key, _Entry())
            entry.failures += 1
            entry.last_failure = now

    def record_success(self, key: str) -> None:
        with self._lock:
            self._entries.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._entries.clear()
