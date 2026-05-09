from pydantic import BaseModel, Field

from api.schemas.base import RepoRequestBase


# Models for the API
class ChatMessage(BaseModel):
    role: str  # 'user' or 'assistant'
    content: str


class ChatCompletionRequest(RepoRequestBase):
    """
    Model for requesting a chat completion.
    """

    messages: list[ChatMessage] = Field(..., description="List of chat messages")
