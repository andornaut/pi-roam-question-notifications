.DEFAULT_GOAL := check

NODE_IMAGE := node:26.15.1
BROWSER_IMAGE := mcr.microsoft.com/playwright:v1.66.1-noble
MARKDOWN_IMAGE := node:26.15.1
SHELLCHECK_IMAGE := koalaman/shellcheck:v0.12.0

export NODE_IMAGE BROWSER_IMAGE MARKDOWN_IMAGE SHELLCHECK_IMAGE
export CHECK_TIMEOUT_SECONDS CHECK_MEMORY CHECK_SCRATCH_SIZE CHECK_WORK_SIZE CHECK_TMP_SIZE

.PHONY: check lint test build

check lint test build:
	@./tests/container/check-stock $@
