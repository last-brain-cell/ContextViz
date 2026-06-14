"""Populate backend/tiktoken_cache with the cl100k_base BPE blob.

Run before building the wheel or the frozen binary so the offline cache matches
the installed tiktoken version. Sets TIKTOKEN_CACHE_DIR *before* importing
tiktoken so the download lands in our committed cache dir.
"""

import os
import pathlib

CACHE = pathlib.Path(__file__).resolve().parent.parent / "tiktoken_cache"
CACHE.mkdir(parents=True, exist_ok=True)
os.environ["TIKTOKEN_CACHE_DIR"] = str(CACHE)

import tiktoken  # noqa: E402

tiktoken.get_encoding("cl100k_base")
print(f"warmed tiktoken cache at {CACHE}")
