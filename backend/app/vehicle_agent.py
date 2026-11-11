from typing import TypedDict

from langchain.tools import tool
from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context
from pydantic import JsonValue

from .vehicle_domain import LIVE_PROTOCOL_VERSION
from .vehicle_models import AppError
from .vehicle_adapter import MCPAdapter


class VehicleState(TypedDict):
    evidence: dict[str, dict[str, JsonValue]]
    steps: list[str]
    result: dict[str, JsonValue]


class VehicleServiceAgent:
    """Fixed, evidence-first LangGraph host; never infers safety or repair decisions."""

    def __init__(self, adapter: MCPAdapter):
        self.adapter = adapter

    async def run(self, actor: str, workspace: str, vehicle_id: str, workflow: str,
                  request_id: str, question: str, trace: str) -> dict:
        async with self.adapter.connect(actor, workspace, trace) as client:
            await client.get_prompt("diagnostic_workflow", {"vehicle_id": vehicle_id})

            @tool
            async def vehicle_read_tool(name: str, arguments: dict[str, JsonValue]) -> dict[str, JsonValue]:
                """Invoke a registered read-only vehicle capability through the scoped MCP session."""
                if name not in {"diagnostics_lookup", "service_bulletins", "maintenance_windows"}:
                    raise AppError("permission_denied", "The vehicle workflow cannot invoke write capabilities.", 403)
                return await self.adapter.invoke(client, actor, workspace, request_id, name, arguments, trace)

            stages = [("diagnostic_context", "diagnostics_lookup"), ("bulletin_context", "service_bulletins")]
            if workflow == "maintenance":
                stages.append(("maintenance_context", "maintenance_windows"))
            graph = StateGraph(VehicleState)
            previous = START
            for stage, capability in stages:
                async def read_stage(state, current=stage, name=capability):
                    response = await vehicle_read_tool.ainvoke({"name": name, "arguments": {"vehicle_id": vehicle_id}})
                    return {"evidence": {**state["evidence"], name: response}, "steps": [*state["steps"], current]}
                graph.add_node(stage, read_stage)
                graph.add_edge(previous, stage)
                previous = stage

            def compose(state):
                evidence = state["evidence"]
                documents = [Document(page_content=str(value), metadata={"capability": name})
                             for name, value in evidence.items()]
                prompt = ChatPromptTemplate.from_messages([
                    ("system", "Use synthetic vehicle evidence only. Do not infer roadworthiness or prescribe repairs."),
                    ("human", "Summarize {workflow} context for vehicle {vehicle_id}. Note: {question}"),
                ])
                formatted = prompt.invoke({"workflow": workflow, "vehicle_id": vehicle_id, "question": question})
                if len(formatted.to_messages()) != 2 or not documents:
                    raise AppError("provider_contract", "Vehicle workflow evidence context is incomplete.", 502)
                result = {"workflow": workflow, "vehicle_id": vehicle_id, "evidence": evidence,
                          "rpc_request_id": request_id, "protocol_version": LIVE_PROTOCOL_VERSION,
                          "workflow_steps": [*state["steps"], "compose_vehicle_context"],
                          "limitations": "Synthetic vehicle data only. This is not a safety determination, repair instruction or booked appointment."}
                return {"result": result}

            graph.add_node("compose_vehicle_context", compose)
            graph.add_edge(previous, "compose_vehicle_context")
            graph.add_edge("compose_vehicle_context", END)
            with tracing_context(enabled=False):
                result = await graph.compile().ainvoke({"evidence": {}, "steps": [], "result": {}}, config={"recursion_limit": 8})
            return result["result"]
