.DEFAULT_GOAL := help

.PHONY: help run

help:
	@printf '%s\n' 'make run  Fetch new data, generate the dashboard, and serve it locally'

run:
	npm run sync
	npm run dev
