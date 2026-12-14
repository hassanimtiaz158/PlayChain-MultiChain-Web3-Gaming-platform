param(
  [Parameter(Mandatory = $true)][string]$Network,
  [Parameter(Mandatory = $true)][string]$Address,
  [string[]]$ConstructorArgs = @()
)

$arguments = @("verify", "--network", $Network, $Address) + $ConstructorArgs
& npx hardhat @arguments
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
