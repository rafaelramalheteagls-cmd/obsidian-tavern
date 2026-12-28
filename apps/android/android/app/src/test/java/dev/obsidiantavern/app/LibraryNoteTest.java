package dev.obsidiantavern.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import java.io.File;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class LibraryNoteTest {
    @Rule public final TemporaryFolder root = new TemporaryFolder();

    @Test public void aNoteIsReplacedWholeAndADamagedOneStillCounts() throws Exception {
        File file = new File(root.getRoot(), "note.json");
        LibraryNote note = new LibraryNote(file);
        assertNull(note.read());
        note.write("{\"chats\":3}");
        note.write("{\"chats\":4}");
        assertEquals("{\"chats\":4}", new LibraryNote(file).read());
        assertArrayEquals(new String[]{"note.json"}, root.getRoot().list());
        assertThrows(Exception.class, () -> note.write("x".repeat(2000)));
        assertEquals("{\"chats\":4}", note.read());
        Files.write(file.toPath(), new byte[5000]);
        assertEquals("", note.read());
    }
}
