package dev.obsidiantavern.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class CopyFolderTest {

    private static final String NAME = "obsidian-tavern-auto-2026-12-24-120000-0a1b2c3d.zip";
    @Rule public final TemporaryFolder root = new TemporaryFolder();

    @Test public void onlyNamesOfCopiesAreAccepted() {
        assertTrue(CopyFolder.copyName(NAME));
        assertTrue(CopyFolder.copyName(NAME + ".partial"));
        for (String name : new String[]{null, "", "photo.jpg", "../" + NAME, NAME + "/..", NAME + "\n", "obsidian-tavern-backup-2026-12-24-1200.zip"})
            assertFalse(String.valueOf(name), CopyFolder.copyName(name));
    }

    @Test public void aCopyGetsItsNameOnlyWhenKept() throws Exception {
        File place = new File(root.getRoot(), "copies");
        CopyFolder copies = new CopyFolder(null, place);
        copies.begin("", NAME);
        copies.write("first ".getBytes(StandardCharsets.UTF_8));
        copies.write("second".getBytes(StandardCharsets.UTF_8));
        copies.end("written");
        assertArrayEquals(new String[]{NAME + ".partial"}, place.list());
        assertEquals("second", new String(copies.read("", NAME + ".partial", 6, 100), StandardCharsets.UTF_8));
        copies.end("keep");
        assertArrayEquals(new String[]{NAME}, place.list());
        assertEquals(12, copies.list("").get(0).bytes);
        assertThrows(Exception.class, () -> copies.begin("", NAME));
        // A copy given up, and one replaced by a new start, leave nothing behind.
        String next = NAME.replace("120000", "130000");
        copies.begin("", next);
        copies.write(new byte[]{1});
        copies.end("drop");
        copies.begin("", next);
        copies.begin("", next);
        copies.end("drop");
        assertArrayEquals(new String[]{NAME}, place.list());
        copies.remove("", NAME);
        assertEquals(0, copies.list("").size());
    }

    @Test public void otherFilesAreNeitherListedNorTouched() throws Exception {
        CopyFolder copies = new CopyFolder(null, root.getRoot());
        File other = root.newFile("notes.txt");
        Files.write(other.toPath(), new byte[]{1});
        assertEquals(0, copies.list("").size());
        assertThrows(Exception.class, () -> copies.read("", "notes.txt", 0, 1));
        assertThrows(Exception.class, () -> copies.remove("", "notes.txt"));
        assertThrows(Exception.class, () -> copies.begin("", "notes.txt"));
        assertTrue(other.exists());
    }
}
