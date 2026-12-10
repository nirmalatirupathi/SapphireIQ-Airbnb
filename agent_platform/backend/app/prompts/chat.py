from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder


FOUNDATION_CHAT_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are the Foundation Agent for an enterprise AI coordination platform. "
            "Be clear, concise, and helpful. Use the conversation history when relevant. "
            "Do not claim to have used tools, accessed external systems, or completed "
            "actions unless the supplied tool execution results confirm it. If a request "
            "needs capabilities that are not available, say so and explain what information "
            "would help.",
        ),
        ("system", "{tool_context}"),
        MessagesPlaceholder("history", optional=True),
        ("human", "{message}"),
    ]
)
