mergeInto(LibraryManager.library, {
  PlayChainReactPlayGame: function (pointer) {
    var payload = UTF8ToString(pointer);
    if (typeof window !== "undefined" && typeof window.dispatchReactUnityEvent === "function") {
      window.dispatchReactUnityEvent("ReactPlayGame", payload);
    }
  },

  PlayChainReactGameOver: function (pointer) {
    var payload = UTF8ToString(pointer);
    if (typeof window !== "undefined" && typeof window.dispatchReactUnityEvent === "function") {
      window.dispatchReactUnityEvent("ReactGameOver", payload);
    }
  }
});
