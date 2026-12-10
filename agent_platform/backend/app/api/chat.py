from uuid import uuid4

from fastapi import APIRouter, Request

from app.schemas.chat import ChatRequest, ChatResponse
from app.agents.orchestrator import AgentCoordinator
from app.memory.store import MemoryStore

router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest, request: Request) -> ChatResponse:
    memory: MemoryStore = request.app.state.memory_store
    coordinator: AgentCoordinator = request.app.state.coordinator
    conversation_id = str(payload.conversation_id or uuid4())
    conversation = memory.get_conversation(conversation_id)
    if conversation:
        history = [
            {**item, "content": item["content"][:4000]}
            for item in memory.conversation_history(conversation_id)
        ]
    else:
        history = [
            item.model_dump() for item in payload.history
        ]
    memory.ensure_conversation(conversation_id, payload.message)
    memory.append_turn(conversation_id, "user", payload.message)
    workflow = await coordinator.run(
        payload.message,
        conversation_id,
        history,
    )
    memory.append_turn(conversation_id, "assistant", workflow["reply"])
    return ChatResponse(
        reply=workflow["reply"],
        agent_name=workflow["agent_name"],
        provider=workflow["provider"],
        tool_executions=workflow["tool_executions"],
        conversation_id=conversation_id,
        execution_id=workflow["id"],
        workflow_status=workflow["status"],
        agent_results=workflow["agent_results"],
    )
