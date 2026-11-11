import os
import sys
from pathlib import Path

import pytest
from mcp import Client
from mcp.client.stdio import StdioServerParameters

from app.vehicle_domain import LIVE_PROTOCOL_VERSION
from app.vehicle_store import Store


def params(actor="demo-advisor", workspace="dealer-north"):
    return StdioServerParameters(command=sys.executable,
                                 cwd=Path(__file__).resolve().parents[1],
                                 args=["-m", "app.vehicle_mcp", "--actor", actor, "--workspace", workspace,
                                       "--trace", "vehicle-protocol-test"],
                                 env={"DATABASE_URL": os.environ["DATABASE_URL"], "PYTHONUNBUFFERED": "1",
                                      "PYTHONDONTWRITEBYTECODE": "1"})


@pytest.mark.asyncio
async def test_official_sdk_vehicle_tools_resource_prompt_and_version():
    Store(os.environ["DATABASE_URL"]).initialize()
    async with Client(params(), read_timeout_seconds=5) as client:
        assert client.protocol_version == LIVE_PROTOCOL_VERSION
        tools = (await client.list_tools()).tools
        by_name = {item.name: item for item in tools}
        assert set(by_name) == {"diagnostics_lookup", "maintenance_windows", "service_bulletins", "schedule_maintenance"}
        assert by_name["diagnostics_lookup"].annotations.read_only_hint is True
        assert by_name["schedule_maintenance"].annotations.read_only_hint is False
        assert any(item.name == "vehicle_record" for item in (await client.list_resource_templates()).resource_templates)
        assert any(item.name == "diagnostic_workflow" for item in (await client.list_prompts()).prompts)
        diagnostic = await client.call_tool("diagnostics_lookup", {"vehicle_id": "VH-1042"})
        assert diagnostic.is_error is False
        assert diagnostic.structured_content["diagnostic"]["code"] == "P0A80"
        resource = await client.read_resource("vehicle://dealer-north/vehicles/VH-1042")
        assert "VH-1042" in resource.contents[0].text
        prompt = await client.get_prompt("diagnostic_workflow", {"vehicle_id": "VH-1042"})
        assert prompt.messages


@pytest.mark.asyncio
async def test_vehicle_resource_cannot_cross_workspace():
    async with Client(params(actor="demo-owner"), read_timeout_seconds=5) as client:
        with pytest.raises(Exception):
            await client.read_resource("vehicle://dealer-west/vehicles/VH-2088")
