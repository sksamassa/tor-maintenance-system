# Quality gate: every check the project can actually run, in one command.
#
# Written in PowerShell rather than Node because the sandbox that this project was
# developed in forbids a Node process from spawning children with piped stdio — which is
# exactly what a Node-based runner would need. PowerShell invokes the checks directly, so
# this gate runs everywhere the rest of the tooling runs.
#
# Run from the repository root:
#     & .\scripts\quality-gate.ps1
#
# Exit code 0 means every check passed.

$ErrorActionPreference = "Stop"

$node = "C:\Users\sksamassa\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$failures = 0

function Section($label) { Write-Output ""; Write-Output "== $label" }

Section "types (tsc --noEmit)"
& $node node_modules/typescript/bin/tsc --noEmit
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "lint (eslint --quiet)"
& $node node_modules/eslint/bin/eslint.js . --quiet
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "database invariants (db/scripts/verify-*.mjs)"
$scripts = @(
  "verify-classifier-schema",
  "verify-instance-schema",
  "verify-plan-freeze",
  "verify-parameter-rules",
  "verify-org-model",
  "verify-session-token",
  "verify-date-types",
  "verify-constraint-kinds",
  "verify-enum-alignment",
  "verify-works-batch"
)
$passed = 0
$failed = 0
foreach ($name in $scripts) {
  $output = & $node --env-file-if-exists=.env "db/scripts/$name.mjs" 2>&1 | Out-String
  $p = ([regex]::Matches($output, "(?m)^PASS ")).Count
  $f = ([regex]::Matches($output, "(?m)^FAIL ")).Count
  $passed += $p
  $failed += $f
  if ($f -gt 0) { Write-Output "   $name : $f failed"; Write-Output $output }
}
Write-Output "   $passed passed, $failed failed"
if ($failed -gt 0) { $failures++ }

Section "openapi static copy (scripts/emit-openapi.mjs --check)"
& $node scripts/emit-openapi.mjs --check
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "accessibility (scripts/verify-a11y.mjs)"
& $node scripts/verify-a11y.mjs
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "form fields (scripts/verify-form-fields.mjs)"
& $node scripts/verify-form-fields.mjs
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "routes (scripts/verify-routes.mjs)"
& $node scripts/verify-routes.mjs
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "traceability references (scripts/verify-traceability.mjs)"
& $node scripts/verify-traceability.mjs
if ($LASTEXITCODE -ne 0) { $failures++; Write-Output "   FAILED" } else { Write-Output "   ok" }

Section "summary"
if ($failures -eq 0) {
  Write-Output "   all checks passed"
  exit 0
}

Write-Output "   $failures section(s) failed"
exit 1
