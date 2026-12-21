import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque

from pwdlib import PasswordHash

password_hasher = PasswordHash.recommended()

# Se compara contra este hash cuando el correo no existe, para que la respuesta
# tarde lo mismo y no revele qué correos tienen cuenta.
_DUMMY_HASH = password_hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    valid = password_hasher.verify(password, password_hash or _DUMMY_HASH)
    return valid and password_hash is not None


def new_token() -> tuple[str, str]:
    """Devuelve el token para la persona y el hash que se guarda en la base de datos."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class AttemptLimiter:
    """Limita intentos fallidos por clave. Vive en memoria: vale para un solo proceso."""

    def __init__(self, max_attempts: int, window_seconds: int):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def is_blocked(self, key: str) -> bool:
        with self._lock:
            self._prune()
            return len(self._failures.get(key, ())) >= self.max_attempts

    def record_failure(self, key: str) -> None:
        with self._lock:
            self._failures[key].append(time.monotonic())

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._failures.clear()

    def _prune(self) -> None:
        cutoff = time.monotonic() - self.window_seconds
        for key in list(self._failures):
            failures = self._failures[key]
            while failures and failures[0] <= cutoff:
                failures.popleft()
            if not failures:
                del self._failures[key]


login_limiter = AttemptLimiter(max_attempts=10, window_seconds=15 * 60)
