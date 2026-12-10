from fastapi import APIRouter, HTTPException, Query, Request

from app.memory.store import MemoryStore
from app.schemas.coordination import (
    ConversationDetail,
    ConversationSummary,
    LongTermMemory,
    LongTermMemoryCreate,
    MemorySearchResponse,
)

router = APIRouter(prefix="/api/memory", tags=["memory"])


@router.get("/conversations", response_model=list[ConversationSummary])
def list_conversations(
    request: Request,
    limit: int = Query(default=50, ge=1, le=100),
) -> list[ConversationSummary]:
    memory: MemoryStore = request.app.state.memory_store
    return [
        ConversationSummary.model_validate(item)
        for item in memory.list_conversations(limit=limit)
    ]


@router.get(
    "/conversations/{conversation_id}", response_model=ConversationDetail
)
def get_conversation(conversation_id: str, request: Request) -> ConversationDetail:
    memory: MemoryStore = request.app.state.memory_store
    conversation = memory.get_conversation(conversation_id)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation memory was not found.")
    return ConversationDetail.model_validate(conversation)


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, request: Request) -> dict[str, bool]:
    memory: MemoryStore = request.app.state.memory_store
    if not memory.delete_conversation(conversation_id):
        raise HTTPException(status_code=404, detail="Conversation memory was not found.")
    return {"deleted": True}


@router.get("/knowledge", response_model=MemorySearchResponse)
def search_knowledge(
    request: Request,
    q: str | None = Query(default=None, max_length=500),
    limit: int = Query(default=50, ge=1, le=100),
) -> MemorySearchResponse:
    memory: MemoryStore = request.app.state.memory_store
    query = q.strip() if q and q.strip() else None
    return MemorySearchResponse(
        memories=[
            LongTermMemory.model_validate(item)
            for item in memory.search_memories(query=query, limit=limit)
        ]
    )


@router.post("/knowledge", response_model=LongTermMemory, status_code=201)
def create_knowledge(
    payload: LongTermMemoryCreate, request: Request
) -> LongTermMemory:
    memory: MemoryStore = request.app.state.memory_store
    return LongTermMemory.model_validate(
        memory.save_memory(
            content=payload.content,
            category=payload.category,
            source="user",
        )
    )


@router.delete("/knowledge/{memory_id}")
def delete_knowledge(memory_id: str, request: Request) -> dict[str, bool]:
    memory: MemoryStore = request.app.state.memory_store
    if not memory.delete_memory(memory_id):
        raise HTTPException(status_code=404, detail="Knowledge memory was not found.")
    return {"deleted": True}
