package dev.obsidiantavern.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * The files behind the storage of the page. When the browser loses only its list of them, they stay here without a name,
 * and the next files it creates are written over them.
 */
class OldFiles {
    /** What a file of the pool has before its data. */
    private static final int HEADER = 4096;
    private static final byte[] LIBRARY = "/tavern.sqlite3\0".getBytes(StandardCharsets.UTF_8);
    private final File storage;
    private final File kept;

    OldFiles(File storage, File kept) { this.storage = storage; this.kept = kept; }

    /** Whether a file that held the chats is still here. */
    boolean found() {
        for (File file : filled(storage, new ArrayList<>())) {
            byte[] start = new byte[LIBRARY.length];
            try (InputStream in = new FileInputStream(file)) {
                if (in.read(start) == start.length && java.util.Arrays.equals(start, LIBRARY)) return true;
            } catch (IOException e) { return true; }
        }
        return false;
    }

    /** Copies every file that has data into a folder of its own. It is there whole or not at all, and nothing removes it later. */
    int keep(String name) throws IOException {
        List<File> files = filled(storage, new ArrayList<>());
        if (files.isEmpty()) return 0;
        File done = new File(kept, name), partial = new File(kept, name + ".partial");
        if (done.exists() || !partial.mkdirs()) throw new IOException("folder");
        try {
            for (int i = 0; i < files.size(); i++)
                try (FileOutputStream out = new FileOutputStream(new File(partial, i + 1 + "-" + files.get(i).getName()))) {
                    Files.copy(files.get(i).toPath(), out);
                    out.getFD().sync();
                }
            Files.move(partial.toPath(), done.toPath());
        } catch (IOException e) {
            File[] begun = partial.listFiles();
            if (begun != null) for (File file : begun) file.delete();
            partial.delete();
            throw e;
        }
        return files.size();
    }

    private static List<File> filled(File at, List<File> into) {
        File[] rows = at.listFiles();
        if (rows != null) for (File row : rows)
            if (row.isDirectory()) filled(row, into);
            else if (row.length() > HEADER) into.add(row);
        return into;
    }
}
