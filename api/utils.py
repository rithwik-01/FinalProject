import os

from adalflow.utils import get_adalflow_default_root_path


def airs_root() -> str:
    path = get_adalflow_default_root_path()
    if not os.path.exists(path):
        os.makedirs(path, exist_ok=True)
    return path
