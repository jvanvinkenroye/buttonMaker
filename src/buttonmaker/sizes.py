"""Button-Groessen nach den Badgematic-Datenblaettern (Druckvorlagen-<n>-mm-Buttons.pdf)."""

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class ButtonSize:
    key: str
    label: str
    # Papiereinlage: Hintergrund muss bis hierhin auslaufen, wird umgeklappt.
    paper_mm: float
    # Aussendurchmesser des fertigen Buttons.
    outer_mm: float
    # Groesster sichtbarer Motivbereich auf der Front.
    motif_mm: float
    # Sicherheitszone fuer Text am Rand und runde Motive.
    safe_mm: float

    def to_dict(self) -> dict[str, float | str]:
        return asdict(self)


SIZES: tuple[ButtonSize, ...] = (
    ButtonSize("32", "32 mm Button", 41.4, 32.0, 30.0, 28.0),
    ButtonSize("38", "38 mm Button", 51.0, 37.0, 35.0, 33.0),
    ButtonSize("50", "50 mm Button", 61.1, 49.5, 46.0, 44.0),
    ButtonSize("59", "59 mm Button", 69.8, 57.7, 55.0, 53.0),
)

DEFAULT_SIZE = "32"
