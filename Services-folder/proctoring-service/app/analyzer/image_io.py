import base64
import binascii

import cv2
import numpy as np


class InvalidImageError(ValueError):
    """The submitted image is not a decodable base64 JPEG/PNG — a caller-input problem (422)."""


def decode_image(data: str, max_bytes: int) -> np.ndarray:
    """Decodes a base64 image (raw, or a `data:image/...;base64,` URL as produced by
    canvas.toDataURL in the browser) into an OpenCV BGR array."""
    if not data:
        raise InvalidImageError("Image is empty")

    payload = data
    if payload.startswith("data:"):
        header, _, payload = payload.partition(",")
        if ";base64" not in header or not header[5:].startswith("image/"):
            raise InvalidImageError("Image must be a base64-encoded image data URL")

    try:
        raw = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError):
        raise InvalidImageError("Image is not valid base64")

    if len(raw) > max_bytes:
        raise InvalidImageError(f"Image exceeds the {max_bytes // 1024} KB limit")

    image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise InvalidImageError("Image could not be decoded")
    return image


def resize_to_width(image: np.ndarray, width: int) -> np.ndarray:
    """Downscales (never upscales) to `width`, preserving aspect ratio."""
    height, current_width = image.shape[:2]
    if current_width <= width:
        return image
    scale = width / float(current_width)
    return cv2.resize(image, (width, int(round(height * scale))), interpolation=cv2.INTER_AREA)
