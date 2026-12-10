import hashlib
import math
import re

DIMENSIONS = 384
_TOKEN_PATTERN = re.compile(r"[a-z0-9]+")
_STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
    "in", "is", "it", "of", "on", "or", "that", "the", "this", "to",
    "was", "with",
}


def embed_text(text: str) -> list[float]:
    tokens = [token for token in _TOKEN_PATTERN.findall(text.casefold()) if token not in _STOP_WORDS]
    features: list[tuple[str, float]] = [(token, 1.0) for token in tokens]
    for token in tokens:
        padded = f"^{token}$"
        features.extend(
            (padded[index : index + size], 0.25)
            for size in (3, 4)
            for index in range(max(0, len(padded) - size + 1))
        )

    vector = [0.0] * DIMENSIONS
    for feature, weight in features:
        digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
        value = int.from_bytes(digest, "little")
        vector[value % DIMENSIONS] += weight if value & (1 << 63) else -weight

    magnitude = math.sqrt(sum(value * value for value in vector))
    if magnitude:
        return [value / magnitude for value in vector]
    return vector
