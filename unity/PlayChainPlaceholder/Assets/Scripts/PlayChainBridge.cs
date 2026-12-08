using System;
using System.Runtime.InteropServices;
using UnityEngine;

/// <summary>
/// Minimal placeholder that reproduces the original MattleFun React/Unity bridge.
/// React -> Unity: SendMessage("MainMenu", "BoostingData", json)
/// Unity -> React: window.dispatchReactUnityEvent("ReactPlayGame" | "ReactGameOver", json)
/// </summary>
public class PlayChainBridge : MonoBehaviour
{
    [Serializable]
    public class BoostData
    {
        public int HP;
        public int Armor;
        public int Speed;
        public int Luck;
    }

    [Serializable]
    private class GameStartPayload
    {
        public long startedAt;
    }

    [Serializable]
    private class GameOverPayload
    {
        public int score;
        public string reason;
    }

    [DllImport("__Internal")]
    private static extern void PlayChainReactPlayGame(string payload);

    [DllImport("__Internal")]
    private static extern void PlayChainReactGameOver(string payload);

    public BoostData boost = new BoostData();

    private void Start()
    {
        // The placeholder starts automatically so the bridge can be tested end-to-end.
        Invoke(nameof(StartGame), 1f);
    }

    /// <summary>Called from React with the boost payload.</summary>
    public void BoostingData(string json)
    {
        try
        {
            boost = JsonUtility.FromJson<BoostData>(json) ?? new BoostData();
        }
        catch (Exception)
        {
            boost = new BoostData();
        }

        Debug.Log($"PlayChain boost: HP={boost.HP} Armor={boost.Armor} Speed={boost.Speed} Luck={boost.Luck}");
    }

    public void StartGame()
    {
        var payload = JsonUtility.ToJson(new GameStartPayload { startedAt = DateTime.UtcNow.Ticks });
        PlayChainReactPlayGame(payload);
        Invoke(nameof(EndGame), 5f);
    }

    public void EndGame()
    {
        var payload = JsonUtility.ToJson(new GameOverPayload { score = 100, reason = "placeholder-build" });
        PlayChainReactGameOver(payload);
    }
}
