import json
import os
import sys


def main():
    raw = sys.stdin.read()
    payload = json.loads(raw) if raw.strip() else {}
    action = str(payload.get("action", "")).strip().lower()

    try:
        import pyautogui

        pyautogui.FAILSAFE = False

        if action == "type":
            text = str(payload.get("text", ""))
            press_enter = bool(payload.get("pressEnter", False))
            pyautogui.write(text, interval=0.015)
            if press_enter:
                pyautogui.press("enter")
            print(json.dumps({"ok": True, "message": f"Typed text ({len(text)} chars)."}))
            return

        if action == "hotkey":
            keys = payload.get("keys", [])
            if isinstance(keys, str):
                keys = [k.strip().lower() for k in keys.replace("+", " ").split() if k.strip()]
            if not keys:
                print(json.dumps({"ok": False, "message": "No keys provided."}))
                return
            pyautogui.hotkey(*keys)
            print(json.dumps({"ok": True, "message": f"Pressed hotkey: {'+'.join(keys)}"}))
            return

        if action == "press":
            key = str(payload.get("key", "enter")).strip().lower()
            pyautogui.press(key)
            print(json.dumps({"ok": True, "message": f"Pressed key: {key}"}))
            return

        if action == "scroll":
            amount = int(payload.get("amount", -500))
            pyautogui.scroll(amount)
            print(json.dumps({"ok": True, "message": f"Scrolled by {amount}."}))
            return

        if action == "screenshot_save":
            out_dir = os.path.join(os.path.expanduser("~"), "Pictures", "Ganuu-Screenshots")
            os.makedirs(out_dir, exist_ok=True)
            import time

            filename = f"ganuu_shot_{int(time.time())}.png"
            out_path = os.path.join(out_dir, filename)
            img = pyautogui.screenshot()
            img.save(out_path)
            print(json.dumps({"ok": True, "message": f"Saved screenshot to {out_path}", "path": out_path}))
            return

        if action == "list_windows":
            import pygetwindow as gw

            titles = [w.title for w in gw.getAllWindows() if w.title and w.title.strip()]
            print(json.dumps({"ok": True, "message": "Open windows: " + ", ".join(titles[:20]), "windows": titles[:20]}))
            return

        if action == "focus_window":
            import pygetwindow as gw

            query = str(payload.get("query", "")).lower().strip()
            for w in gw.getAllWindows():
                if w.title and query in w.title.lower():
                    try:
                        if w.isMinimized:
                            w.restore()
                        w.activate()
                        print(json.dumps({"ok": True, "message": f"Focused window: {w.title}"}))
                        return
                    except Exception:
                        pass
            print(json.dumps({"ok": False, "message": f"No open window matching '{query}'."}))
            return

        if action == "minimize_all":
            pyautogui.hotkey("win", "d")
            print(json.dumps({"ok": True, "message": "Minimized all windows (Show Desktop)."}))
            return

        if action == "close_active_window":
            pyautogui.hotkey("alt", "f4")
            print(json.dumps({"ok": True, "message": "Closed active window."}))
            return

        if action == "switch_window":
            pyautogui.hotkey("alt", "tab")
            print(json.dumps({"ok": True, "message": "Switched active window."}))
            return

        print(json.dumps({"ok": False, "message": f"Unknown laptop control action: {action}"}))
    except Exception as exc:
        print(json.dumps({"ok": False, "message": f"Automation error: {exc}"}))


if __name__ == "__main__":
    main()
