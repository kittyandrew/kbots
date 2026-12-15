import aiohttp


def connect(config) -> aiohttp.ClientSession:
    """The opencode API of the pes-opencode sidecar, which runs the fact-check and the table's vehicles agent."""
    auth = {"Authorization": aiohttp.encode_basic_auth("opencode", config.get("opencode", "password"))}
    return aiohttp.ClientSession(base_url=config.get("opencode", "url"), headers=auth, raise_for_status=True)
