# PlayChain Unity Placeholder

This is **not** the original MattleFun game. It is a minimal Unity project that
reproduces the exact React/Unity bridge so the frontend can be tested end-to-end
until the real Unity project is supplied.

## Requirements
- Unity Editor (Unity 6 LTS recommended) with **WebGL Build Support** module.

## Build

From PowerShell:

```powershell
& "C:\Program Files\Unity\Hub\Editor\<version>\Editor\Unity.exe" `
  -batchmode -quit `
  -projectPath "D:\MattleFun\unity\PlayChainPlaceholder" `
  -executeMethod PlayChainBuild.BuildWebGL `
  -logFile -
```

Or open the project in Unity and use **PlayChain → Build WebGL**.

The build is written directly to:

```
D:\MattleFun\frontend\public\build
```

## Bridge contract
- React → Unity: `SendMessage("MainMenu", "BoostingData", json)`
- Unity → React: `window.dispatchReactUnityEvent("ReactPlayGame", json)` and `("ReactGameOver", json)`

The placeholder starts a session after 1 second and ends it after 5 seconds with
score `100`.
