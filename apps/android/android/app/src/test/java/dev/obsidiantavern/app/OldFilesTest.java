package dev.obsidiantavern.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class OldFilesTest {
    @Rule public final TemporaryFolder root = new TemporaryFolder();

    private static byte[] pool(String name, int size) {
        return Arrays.copyOf(name.getBytes(StandardCharsets.UTF_8), size);
    }

    @Test public void filesTheBrowserForgotAreFoundAndCopiedUnchanged() throws Exception {
        File storage = new File(root.getRoot(), "File System"), kept = new File(root.getRoot(), "kept");
        OldFiles old = new OldFiles(storage, kept);
        assertFalse(old.found());
        assertEquals(0, old.keep("a"));
        assertFalse(kept.exists());
        File folder = new File(storage, "000/t/00");
        assertTrue(folder.mkdirs());
        // Files of the pool that hold nothing, and one of another name.
        Files.write(new File(folder, "00000001").toPath(), pool("/tavern.sqlite3", 4096));
        Files.write(new File(folder, "00000002").toPath(), pool("/files.sqlite3", 9000));
        assertFalse(old.found());
        byte[] library = pool("/tavern.sqlite3", 20000);
        library[19999] = 7;
        Files.write(new File(folder, "00000003").toPath(), library);
        assertTrue(old.found());
        assertEquals(2, old.keep("a"));
        assertArrayEquals(new String[]{"a"}, kept.list());
        boolean same = false;
        for (File file : new File(kept, "a").listFiles()) same |= Arrays.equals(library, Files.readAllBytes(file.toPath()));
        assertTrue(same);
        // An earlier copy is never replaced, and what is copied stays where it was.
        assertThrows(Exception.class, () -> old.keep("a"));
        assertEquals(2, new File(kept, "a").list().length);
        assertArrayEquals(library, Files.readAllBytes(new File(folder, "00000003").toPath()));
    }
}
