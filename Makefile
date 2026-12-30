.DEFAULT_GOAL := help

.PHONY: help run run-preview

help:
	@printf '%s\n' \
	  'make run          Fetch new data, generate the dashboard, and serve it locally' \
	  'make run-preview  Serve the last generated dashboard without fetching new data'

run:
	npm run sync
	$(MAKE) run-preview

run-preview:
	npm run dev
