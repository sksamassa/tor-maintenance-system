# Regenerate the explanatory note from the live system.
#
# Every artefact in docs/report is derived, not authored in place: the schema comes from
# the database, the operations from the source tree, the renderings from the schema JSON.
# This script runs that chain in dependency order and publishes the result into the
# assignment deliverable.
#
# Run from the repository root:
#     pwsh -File scripts/rebuild-report.ps1
#
# Requires: PostgreSQL reachable via .env, and the bundled Python (Pillow, python-docx).
# The order matters: each step consumes files the previous ones write.

$ErrorActionPreference = "Stop"

$node = "C:\Users\sksamassa\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$python = "C:\Users\sksamassa\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
$env:PYTHONIOENCODING = "utf-8"

function Step($label, $script) {
  Write-Output "== $label"
  & $script
  if ($LASTEXITCODE -ne 0) { throw "step failed: $label (exit $LASTEXITCODE)" }
}

# Source-of-truth extraction: database -> JSON and Markdown.
Step "ER model from schema"        { & $node --env-file-if-exists=.env scripts/build-er-diagram.mjs }
Step "ER diagram figure"           { & $python scripts/render_diagrams.py }
Step "stage 4 entity description"  { & $node --env-file-if-exists=.env scripts/build-stage4-description.mjs }
Step "metadata appendix"           { & $node scripts/build-metadata-appendix.mjs }
Step "class model table"           { & $node --env-file-if-exists=.env scripts/build-stage3-class-model.mjs }
Step "class model JSON"            { & $node --env-file-if-exists=.env scripts/emit-classmodel-json.mjs }
Step "class diagram figure"        { & $python scripts/render_classdiagram.py }
Step "use-case catalogue"          { & $node scripts/build-stage2-usecases.mjs }
Step "use-case figure"             { & $python scripts/render_usecase.py }

Step "analysis class figures"      { & $node scripts/render-analysis-classes.mjs }
Step "UML figures (Graphviz)"       { & $node scripts/render-uml.mjs }
Step "UML figures (SVG)"            { & $node scripts/render-uml-svg.mjs }
Step "worked examples appendix"    { & $node --env-file-if-exists=.env scripts/build-examples-appendix.mjs }

# Assembly and publication.
Step "assemble DOCX"               { & $python docs/report/assemble_report.py }
Step "publish into deliverable"    { & $python docs/report/publish.py }

Write-Output ""
Write-Output "Report rebuilt. Verify with:"
Write-Output "  render 2378__МОПИС_задание_3.2.docx and check the page count"
