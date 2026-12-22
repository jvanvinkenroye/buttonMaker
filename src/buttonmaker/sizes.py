"""Button sizes from the Badgematic data sheets (Druckvorlagen-<n>-mm-Buttons.pdf)."""

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class ButtonSize:
    key: str
    # Paper insert: the background has to reach this far, it is folded around the edge.
    paper_mm: float
    # Outer diameter of the finished button.
    outer_mm: float
    # Largest area visible on the front.
    motif_mm: float
    # Safe zone for text near the edge and for round motifs.
    safe_mm: float

    def to_dict(self) -> dict[str, float | str]:
        return asdict(self)


SIZES: tuple[ButtonSize, ...] = (
    ButtonSize("32", 41.4, 32.0, 30.0, 28.0),
    ButtonSize("38", 51.0, 37.0, 35.0, 33.0),
    ButtonSize("50", 61.1, 49.5, 46.0, 44.0),
    ButtonSize("59", 69.8, 57.7, 55.0, 53.0),
)

DEFAULT_SIZE = "32"
