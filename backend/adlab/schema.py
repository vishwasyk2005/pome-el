from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

Rating = Annotated[int, Field(strict=True, ge=1, le=5)]
Ms = Annotated[int, Field(strict=True, ge=0, le=86_400_000)]
Answer = Literal["yes", "no", "not_sure"]
Mode = Literal["research", "demo", "synthetic"]
Variant = Literal["behavioural", "enhanced"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Enroll(Input):
    mode: Literal["demo", "research"]
    consent: Literal[True]
    eligible: bool
    session_key: str = Field(pattern=r"^[a-f0-9]{64}$")


class LoginInput(Input):
    password: str = Field(min_length=1, max_length=256)


class Event(Input):
    id: UUID
    kind: Literal[
        "ad_start", "menu_open", "menu_close", "detail_open", "detail_close",
        "buy_intent", "image_open", "image_close", "scroll", "ad_view",
    ]
    at_ms: Ms
    active_ms: Ms | None = None
    disclosure_ms: Ms | None = None
    depth: float | None = Field(default=None, ge=0, le=1)

    @model_validator(mode="after")
    def validate_payload(self):
        if self.kind == "scroll" and self.depth is None:
            raise ValueError("Scroll depth is required for scroll events.")
        if self.kind == "ad_view" and self.active_ms is not None and self.active_ms > self.at_ms:
            raise ValueError("Active viewing time exceeds the exposure timeline.")
        if self.disclosure_ms is not None and self.active_ms is not None and self.disclosure_ms > self.active_ms:
            raise ValueError("Disclosure viewing time exceeds active viewing time.")
        return self


class Rate(Input):
    answers: dict[str, Rating]
    product_familiarity: Rating
    category_interest: Rating
    questionnaire_ms: Ms | None
    question_ms: dict[str, Ms | None]
    events: list[Event] = Field(max_length=1200)


class AdAwareness(Input):
    ai_origin: Answer
    noticed: Answer
    recognition: Literal["ai", "other", "not_sure"] | None

    @model_validator(mode="after")
    def validate_recognition(self):
        if (self.noticed == "yes") != (self.recognition is not None):
            raise ValueError("Report the label wording only if you noticed it.")
        return self


class Finish(Input):
    ai_familiarity: Rating
    awareness: dict[UUID, AdAwareness] = Field(min_length=2, max_length=2)


class PredictionInput(Input):
    variant: Variant = "behavioural"
    exposure_id: str | None = Field(default=None, max_length=80)
    active_view_ms: Ms | None = None
    total_view_ms: Ms | None = None
    menu_opened: bool | None = None
    menu_click_count: int | None = Field(default=None, strict=True, ge=0, le=1200)
    first_menu_ms: Ms | None = None
    disclosure_visible_ms: Ms | None = None
    product_details_clicks: int | None = Field(default=None, strict=True, ge=0, le=1200)
    buy_clicked: bool | None = None
    buy_click_count: int | None = Field(default=None, strict=True, ge=0, le=1200)
    first_product_ms: Ms | None = None
    image_interactions: int | None = Field(default=None, strict=True, ge=0, le=1200)
    scroll_count: int | None = Field(default=None, strict=True, ge=0, le=1200)
    scroll_depth: float | None = Field(default=None, ge=0, le=1)
    interaction_count: int | None = Field(default=None, strict=True, ge=0, le=1200)
    position: Literal[1, 2] | None = None
    condition: Literal["A", "B", "C"] | None = None
    category: str | None = Field(default=None, max_length=50)
    ai_familiarity: Rating | None = None
    ai_origin: Answer | None = None
    noticed: Answer | None = None
    recognition: Literal["ai", "other", "not_sure"] | None = None

    @model_validator(mode="after")
    def validate_manual_features(self):
        if self.exposure_id:
            return self
        if None in (self.position, self.condition, self.category):
            raise ValueError("Enter an advertisement position, condition and category.")
        if self.active_view_ms is not None and self.total_view_ms is not None and self.active_view_ms > self.total_view_ms:
            raise ValueError("Active time must fit within total viewing time.")
        if self.disclosure_visible_ms is not None and self.active_view_ms is not None and self.disclosure_visible_ms > self.active_view_ms:
            raise ValueError("Disclosure time must fit within active viewing time.")
        for elapsed in (self.first_menu_ms, self.first_product_ms):
            if elapsed is not None and self.total_view_ms is not None and elapsed > self.total_view_ms:
                raise ValueError("Interaction timestamps must fit within total viewing time.")
        if self.condition == "C" and self.disclosure_visible_ms not in {None, 0}:
            raise ValueError("Condition C has no disclosure.")
        if self.variant == "enhanced" and None in (self.ai_origin, self.noticed, self.ai_familiarity):
            raise ValueError("Enter the enhanced model's familiarity and awareness fields.")
        if self.variant == "enhanced" and (self.noticed == "yes") != (self.recognition is not None):
            raise ValueError("Enter recognition wording only when origin information was noticed.")
        return self
