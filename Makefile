.DEFAULT_GOAL := help

OPEN ?= $(if $(filter Darwin,$(shell uname -s)),open,xdg-open)
DASHBOARD := .local/site/personal/dashboard.html

.PHONY: help run render

help:
	@printf '%s\n' \
	  'make run     Fetch new data, save a snapshot, and open the dashboard' \
	  'make render  Recalculate and open the dashboard from the last snapshot (offline)'

run render:
	node src/cli.mjs $@
	@$(OPEN) "$(DASHBOARD)" || printf 'Open this file in your browser: %s\n' "$(DASHBOARD)"
