package dev.obsidiantavern.app;

import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;

/**
 * Offers the system Back button to the page first, which closes its open dialog or side drawer
 * (src/back.ts). If the page has nothing to close, or does not answer, the app goes to the background as with
 * the Home button. The default would close the page, and with it a reply that is still being written.
 */
class PageBack extends OnBackPressedCallback {

    static final String SCRIPT = "globalThis.tavernBack?.()===true";
    static final long DEADLINE_MS = 2000;

    /** Runs the script in the page and gives its JSON result to the answer. */
    interface Page {
        void ask(String script, Answer answer);
    }

    interface Answer {
        void accept(String result);
    }

    interface Timer {
        void after(long milliseconds, Runnable task);
    }

    private final Page page;
    private final Timer timer;
    private final Runnable leave;
    private boolean asking;

    PageBack(WebView view, Runnable leave) {
        this(
            (script, answer) -> view.evaluateJavascript(script, answer::accept),
            (milliseconds, task) -> new Handler(Looper.getMainLooper()).postDelayed(task, milliseconds),
            leave
        );
    }

    PageBack(Page page, Timer timer, Runnable leave) {
        super(true);
        this.page = page;
        this.timer = timer;
        this.leave = leave;
    }

    @Override
    public void handleOnBackPressed() {
        if (asking) return;
        asking = true;
        // Each press settles once: a late answer or an old deadline must not act on the next press.
        boolean[] settled = { false };
        page.ask(SCRIPT, result -> settle(settled, "true".equals(result)));
        timer.after(DEADLINE_MS, () -> settle(settled, false));
    }

    private void settle(boolean[] settled, boolean handled) {
        if (settled[0]) return;
        settled[0] = true;
        asking = false;
        if (handled) return;
        leave.run();
    }
}
