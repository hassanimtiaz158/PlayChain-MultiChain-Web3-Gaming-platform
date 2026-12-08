#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Builds the placeholder WebGL output directly into the Next.js frontend's
/// public/build folder so react-unity-webgl can load it with the existing paths.
/// </summary>
public static class PlayChainBuild
{
    [MenuItem("PlayChain/Build WebGL")]
    public static void BuildWebGL()
    {
        if (!AssetDatabase.IsValidFolder("Assets/Scenes"))
        {
            AssetDatabase.CreateFolder("Assets", "Scenes");
        }

        const string scenePath = "Assets/Scenes/Main.unity";
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("MainMenu");
        root.AddComponent<PlayChainBridge>();
        EditorSceneManager.SaveScene(scene, scenePath);
        AssetDatabase.SaveAssets();

        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, true) };

        var output = Path.GetFullPath(
            Path.Combine(Application.dataPath, "../../../frontend/public/build")
        );
        Directory.CreateDirectory(output);

        var options = new BuildPlayerOptions
        {
            scenes = new[] { scenePath },
            locationPathName = output,
            target = BuildTarget.WebGL,
            options = BuildOptions.None,
        };

        BuildReport report = BuildPipeline.BuildPlayer(options);
        if (report.summary.result != BuildResult.Succeeded)
        {
            throw new Exception($"PlayChain WebGL build failed: {report.summary.result}");
        }

        Debug.Log($"PlayChain WebGL build written to: {output}");
    }
}
#endif
