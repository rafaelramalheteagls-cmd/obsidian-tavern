// Opens the installed Obsidian Tavern: starts the local server with no console, shows it in its own
// Edge (or Chrome) app window and stops the server when that window closes.
// Built with the C# 5 compiler that ships with Windows, so it needs no extra runtime.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Obsidian Tavern")]
[assembly: AssemblyProduct("Obsidian Tavern")]

static class Launcher {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int process);

  static readonly bool Portuguese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "pt";
  static string T(string english, string portuguese) { return Portuguese ? portuguese : english; }

  [STAThread]
  static int Main() {
    // TAVERN_HOME moves data and window profile together, for tests and separate setups.
    string home = Environment.GetEnvironmentVariable("TAVERN_HOME");
    // Copies of the library stay apart from the data, where uninstalling or cleaning up does not reach them.
    string backups;
    if (string.IsNullOrEmpty(home)) {
      home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Obsidian Tavern");
      backups = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Obsidian Tavern Backups");
    }
    else backups = Path.Combine(Path.GetFullPath(home), "backups");
    home = Path.GetFullPath(home);
    string id;
    using (SHA256 sha = SHA256.Create())
      id = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(home.ToLowerInvariant()))).Replace("-", "").Substring(0, 24);
    // The installer looks for this name to know the app is open.
    using (new Mutex(false, "ObsidianTavern.Running"))
    using (Mutex single = new Mutex(false, "Local\\ObsidianTavern." + id))
    using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\ObsidianTavern.Show." + id)) {
      if (!Own(single, 0)) {
        AllowSetForegroundWindow(-1);
        show.Set();
        // The running app answers the event. If it was just leaving instead, this start takes its place.
        if (!Own(single, 1500)) return 0;
      }
      try {
        while (true) {
          show.Reset();
          int result = Run(home, backups, show);
          // Opened again while the last window was closing: start over, now that the old server released the data.
          if (result != 0 || !show.WaitOne(0)) return result;
        }
      }
      catch (Exception error) {
        Fail(home, error.Message);
        return 1;
      }
      finally { single.ReleaseMutex(); }
    }
  }

  static bool Own(Mutex single, int wait) {
    try { return single.WaitOne(wait); }
    catch (AbandonedMutexException) { return true; }
  }

  static int Run(string home, string backups, EventWaitHandle show) {
    string app = AppDomain.CurrentDomain.BaseDirectory;
    Directory.CreateDirectory(home);
    ProcessStartInfo info = new ProcessStartInfo(Path.Combine(app, "node.exe"), "\"" + Path.Combine(app, "app", "server", "src", "desktop.mjs") + "\"");
    info.UseShellExecute = false;
    info.CreateNoWindow = true;
    info.WorkingDirectory = app;
    info.RedirectStandardInput = info.RedirectStandardOutput = info.RedirectStandardError = true;
    info.StandardErrorEncoding = info.StandardOutputEncoding = Encoding.UTF8;
    info.EnvironmentVariables["TAVERN_DATA_ROOT"] = Path.Combine(home, "data");
    info.EnvironmentVariables["TAVERN_BACKUP_ROOT"] = backups;
    info.EnvironmentVariables.Remove("NODE_OPTIONS");
    StringBuilder errors = new StringBuilder();
    using (Process server = Process.Start(info)) {
      server.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs line) {
        lock (errors) if (line.Data != null && errors.Length < 16384) errors.AppendLine(line.Data);
      };
      server.BeginErrorReadLine();
      try {
        string link = null;
        using (ManualResetEvent ready = new ManualResetEvent(false)) {
          Thread reader = new Thread(delegate() {
            try { link = server.StandardOutput.ReadLine(); } catch (Exception) { }
            ready.Set();
          });
          reader.IsBackground = true;
          reader.Start();
          ready.WaitOne(60000);
        }
        Uri address;
        if (link == null || !Uri.TryCreate(link, UriKind.Absolute, out address) || address.Scheme != "http" || address.Host != "127.0.0.1") {
          server.WaitForExit(2000);
          lock (errors) Fail(home, errors.ToString());
          return 1;
        }
        string browser = Browser();
        if (browser == null) {
          Process.Start(link);
          MessageBox.Show(T("Obsidian Tavern is open in your browser.\n\nPress OK to close it.", "O Obsidian Tavern está aberto no seu navegador.\n\nClique em OK para encerrar."), "Obsidian Tavern");
          return 0;
        }
        return Watch(home, show, server, browser, link, address.GetLeftPart(UriPartial.Authority) + "/", errors);
      } finally { Stop(server); }
    }
  }

  static int Watch(string home, EventWaitHandle show, Process server, string browser, string link, string origin, StringBuilder errors) {
    using (Process window = Open(browser, home, link))
    using (ManualResetEvent closed = new ManualResetEvent(false))
    using (ManualResetEvent stopped = new ManualResetEvent(false)) {
      WatchWindow(window, home, closed);
      Signal(server, stopped);
      while (true) {
        switch (WaitHandle.WaitAny(new WaitHandle[] { closed, stopped, show })) {
          case 0: return 0;
          case 1:
            lock (errors) Fail(home, errors.ToString());
            return 1;
          default:
            IntPtr handle = Handle(window);
            // No window here: it is closing, or another browser process has it. Only the second needs a new one.
            if (handle == IntPtr.Zero) {
              if (closed.WaitOne(1500)) { show.Set(); return 0; }
              using (Open(browser, home, origin)) { }
              break;
            }
            if (IsIconic(handle)) ShowWindow(handle, 9);
            SetForegroundWindow(handle);
            break;
        }
      }
    }
  }

  // The window is missing for a moment while the browser starts or ends.
  static IntPtr Handle(Process window) {
    for (int i = 0; i < 25; i++) {
      window.Refresh();
      if (window.HasExited) break;
      if (window.MainWindowHandle != IntPtr.Zero) return window.MainWindowHandle;
      Thread.Sleep(200);
    }
    return IntPtr.Zero;
  }

  // The first browser process can hand the window to another one and exit: Edge relaunches itself, for example
  // when an installer started it, and a window left from before takes over a new start. The profile's lock file
  // exists exactly while any browser process owns the profile, so it decides whether the window is really closed.
  static void WatchWindow(Process window, string home, ManualResetEvent closed) {
    string held = Path.Combine(home, "window", "lockfile");
    Thread waiter = new Thread(delegate() {
      try {
        Stopwatch lived = Stopwatch.StartNew();
        window.WaitForExit();
        // Between two processes the file is briefly missing. Only an early exit can be such a hand-over.
        if (lived.ElapsedMilliseconds < 20000)
          for (int i = 0; i < 40 && !File.Exists(held); i++) Thread.Sleep(200);
        for (int missing = 0; missing < 3; missing = File.Exists(held) ? 0 : missing + 1) Thread.Sleep(250);
        closed.Set();
      } catch (Exception) { }
    });
    waiter.IsBackground = true;
    waiter.Start();
  }

  static void Signal(Process process, ManualResetEvent done) {
    Thread waiter = new Thread(delegate() {
      try { process.WaitForExit(); done.Set(); } catch (Exception) { }
    });
    waiter.IsBackground = true;
    waiter.Start();
  }

  // A profile of its own keeps this window apart from the owner's browsing, extensions and sign-ins,
  // and makes the browser process live exactly as long as the window.
  static Process Open(string browser, string home, string url) {
    ProcessStartInfo info = new ProcessStartInfo(browser, "--app=\"" + url + "\" --user-data-dir=\"" + Path.Combine(home, "window") +
      "\" --no-first-run --no-default-browser-check --disable-background-mode --disable-extensions --disable-sync");
    info.UseShellExecute = false;
    // Set by Windows for installers; the app opened at the end of setup inherits it and Edge would relaunch.
    info.EnvironmentVariables.Remove("__COMPAT_LAYER");
    return Process.Start(info);
  }

  static string Browser() {
    foreach (string name in new[] { "msedge.exe", "chrome.exe" })
      foreach (RegistryKey root in new[] { Registry.LocalMachine, Registry.CurrentUser })
        using (RegistryKey key = root.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" + name)) {
          string path = key == null ? null : key.GetValue(null) as string;
          if (path != null && File.Exists(path = path.Trim('"'))) return path;
        }
    return null;
  }

  static void Stop(Process server) {
    try {
      server.StandardInput.Close();
      if (!server.WaitForExit(10000)) server.Kill();
    } catch (Exception) { }
  }

  static void Fail(string home, string details) {
    string log = Path.Combine(home, "launcher.log");
    try { File.WriteAllText(log, DateTime.Now.ToString("s") + Environment.NewLine + details); } catch (Exception) { }
    MessageBox.Show(T("Obsidian Tavern could not start or stopped unexpectedly. Your chats are kept.\n\nDetails: ",
      "O Obsidian Tavern não abriu ou parou inesperadamente. Suas conversas foram mantidas.\n\nDetalhes: ") + log,
      "Obsidian Tavern", MessageBoxButtons.OK, MessageBoxIcon.Error);
  }
}
