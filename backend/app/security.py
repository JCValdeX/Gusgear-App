import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque

from pwdlib import PasswordHash

password_hasher = PasswordHash.recommended()

# Revisar una contraseña usa a propósito unos 64 MB de memoria (así es difícil adivinarla).
# En la máquina de producción (256 MB) cabe una a la vez: con 2 ya llega al límite y se
# cae. Las demás esperan su turno, que dura una fracción de segundo.
PASSWORD_CHECKS_AT_ONCE = 1
_password_turns = threading.BoundedSemaphore(PASSWORD_CHECKS_AT_ONCE)

# Se compara contra este hash cuando el correo no existe, para que la respuesta
# tarde lo mismo y no revele qué correos tienen cuenta.
_DUMMY_HASH = password_hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    with _password_turns:
        return password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    with _password_turns:
        valid = password_hasher.verify(password, password_hash or _DUMMY_HASH)
    return valid and password_hash is not None


def new_token() -> tuple[str, str]:
    """Devuelve el token para la persona y el hash que se guarda en la base de datos."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class AttemptLimiter:
    """Limita cuántas veces se hace algo por clave en una ventana de tiempo.

    Vive en memoria: vale para un solo proceso (así corre Gusgear hoy). Con varios procesos,
    cada uno lleva su propia cuenta y el límite real se multiplica.
    """

    def __init__(self, max_attempts: int, window_seconds: int):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> bool:
        """Anota un intento y dice si cabe en el límite. Revisar y anotar van en un solo paso,
        así varias peticiones al mismo tiempo no pasan todas antes de que se anote ninguna."""
        with self._lock:
            self._prune()
            attempts = self._failures[key]
            if len(attempts) >= self.max_attempts:
                return False
            attempts.append(time.monotonic())
            return True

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


DAY = 24 * 60 * 60

# Contraseñas: por computadora y correo, y además por correo desde cualquier computadora,
# para que probar desde muchas no sirva para adivinar la de una cuenta.
login_limiter = AttemptLimiter(max_attempts=10, window_seconds=15 * 60)
account_limiter = AttemptLimiter(max_attempts=50, window_seconds=15 * 60)
# Lo que cuesta algo (correos desde nuestra cuenta, la IA de pago), por negocio y por día.
invitation_limiter = AttemptLimiter(max_attempts=30, window_seconds=DAY)
report_limiter = AttemptLimiter(max_attempts=10, window_seconds=DAY)
menu_read_limiter = AttemptLimiter(max_attempts=20, window_seconds=DAY)
# Pedir códigos de "olvidé mi contraseña", por computadora: que nadie use Gusgear para
# llenar de correos a muchas direcciones.
password_reset_limiter = AttemptLimiter(max_attempts=10, window_seconds=15 * 60)
# Abrir tickets digitales, por computadora: un cliente abre uno o dos; un robot que pide
# miles por minuto queda frenado antes de cansar al servidor.
ticket_limiter = AttemptLimiter(max_attempts=60, window_seconds=60)
LIMITERS = [
    login_limiter,
    account_limiter,
    invitation_limiter,
    report_limiter,
    menu_read_limiter,
    password_reset_limiter,
    ticket_limiter,
]
