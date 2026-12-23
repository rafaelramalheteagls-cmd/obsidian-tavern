package dev.obsidiantavern.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public class PageBackTest {

    private final List<PageBack.Answer> asked = new ArrayList<>();
    private final List<Runnable> deadlines = new ArrayList<>();
    private int left;
    private boolean enabledWhileLeaving;
    private PageBack back;

    private PageBack create() {
        back = new PageBack(
            (script, answer) -> asked.add(answer),
            (milliseconds, task) -> deadlines.add(task),
            () -> {
                left++;
                enabledWhileLeaving = back.isEnabled();
            }
        );
        return back;
    }

    @Test
    public void staysWhenThePageClosedSomething() {
        create().handleOnBackPressed();
        asked.get(0).accept("true");
        deadlines.get(0).run();
        assertEquals(0, left);
        assertTrue(back.isEnabled());
    }

    @Test
    public void leavesOnceWhenThePageHadNothingOpen() {
        create().handleOnBackPressed();
        assertEquals(0, left);
        asked.get(0).accept("false");
        deadlines.get(0).run();
        assertEquals(1, left);
        // Disabled while leaving, or the dispatcher would call this callback again; then ready for the next press.
        assertFalse(enabledWhileLeaving);
        assertTrue(back.isEnabled());
    }

    @Test
    public void leavesWhenThePageDoesNotAnswer() {
        create().handleOnBackPressed();
        deadlines.get(0).run();
        assertEquals(1, left);
        asked.get(0).accept("false");
        assertEquals(1, left);
    }

    @Test
    public void leavesWhenTheScriptFails() {
        create().handleOnBackPressed();
        asked.get(0).accept("null");
        assertEquals(1, left);
    }

    @Test
    public void ignoresAPressWhileAsking() {
        create().handleOnBackPressed();
        back.handleOnBackPressed();
        assertEquals(1, asked.size());
        asked.get(0).accept("true");
        back.handleOnBackPressed();
        assertEquals(2, asked.size());
    }

    @Test
    public void anOldDeadlineDoesNotAnswerTheNextPress() {
        create().handleOnBackPressed();
        asked.get(0).accept("true");
        back.handleOnBackPressed();
        deadlines.get(0).run();
        assertEquals(0, left);
        asked.get(1).accept("true");
        assertEquals(0, left);
    }
}
