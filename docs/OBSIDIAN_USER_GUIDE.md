# Preset editor user guide

The Preset editor (earlier called Obsidian Engine) is in both modes. The Inspector and Model Profiles appear in **Advanced** mode. Fresh installs start in Simple: change it in **Settings → Interface mode**.

## Turn modules on and off in a chat

Press **Preset** above the chat. Each module has a switch, under the headings of the preset. A press counts from the next message of this chat; other chats keep what they have. **Use like this in new chats** makes it the start of new ones. **Undo** takes back the last change. A press on the name of a module shows its text, which can be edited there. The rest of this guide is about the full editor.

Switches and texts changed here belong to the chat. The preset in the library, its Revision History and the other chats are not touched. **Save these changes in the preset** writes them there as one new revision, which this chat then uses. If the preset was edited since the chat took it, Tavern asks first, because the chat also takes those newer texts. Applying another revision to the chat replaces its changes. A Tavern older than this feature opens the chat with the switches and texts of its saved revision.

## Start Tavern on Windows

With the [installed app](OPERATIONS.md#windows-installer), open its shortcut. To run from a checkout, open PowerShell in the Tavern repository. For a fresh checkout, run:

```powershell
.\tavern.cmd bootstrap
.\tavern.cmd install --frozen-lockfile
.\tavern.cmd run build
.\tavern.cmd start open
```

After setup, use **Start Tavern.cmd** or the last command above. Tavern opens a paired browser on localhost. Keep any manual pairing URL private. The launcher expects the pinned Node 24.24.0 executable and prints a bootstrap hint if the pin is missing or differs. Start invokes that executable directly. Day-to-day restart uses the same data root. [Backup and recovery](OPERATIONS.md)

## Import, edit and bind

1. Open **Preset editor → Preset Library**. Choose **Import preset (SillyTavern or Obsidian)**, select the original JSON and review its SHA-256, two order scopes, source inventory and warnings. **Confirm import** saves revision 1. Import keeps any provider or live authorization settings in their current state.
2. Use **Selected revision** and **Order scope** to choose the version and ordered entry list. Use **Quick Configuration** to enable verified groups of options in that scope. **Module Manager** edits the same draft and lets you find modules by category or name, reorder scope entries and expand a long template. **Advanced Protocols** exposes placement and trigger settings and prompts for acknowledgment before changing protected protocol properties.
3. Select **Save Revision** when ready. A saved historical revision is read-only. Restoring a historical version creates another revision. Saving alone leaves existing session bindings pinned.
4. Use **Manage bindings** to bind the selected saved revision and scope. A campaign default applies to new sessions. Choose **Session** to bind an existing session explicitly. Open **Campaigns** to create or resume a session and review its pinned configuration.

## Set the model and context budget

A prompt can be reviewed with no AI connected. For owner-operated live use, configure a connection in **API Connections** and independently verify the exact destination, model, capabilities and cost. Use the masked **API Key** field for a required credential and confirm the exact destination before saving. Tavern stores it in the host vault. Saving the connection loads the model list. Enter a model ID manually when the provider does not list models.

Use **Settings → Model Profiles** to create a revision and select it for the connection or active session. Verify context, output, streaming, roles, normalization and supported generation parameters. Local capabilities are assumptions unless independently verified. Preset values fill eligible unset defaults only after opt-in.

- **Strict** blocks an over-budget plan and keeps its selected content.
- **History Priority** reduces eligible history as whole turns, protects recent turns and reserves output capacity.
- **Adaptive Budget** can also reduce explicitly eligible context groups according to the configured priority.

Inspect the budget ledger before changing a binding or disabling modules. Required OMP instructions and operation-critical context are protected.

## Inspect and render

**Quick Inspector** shows compile status and estimated capacity. **Inspect prompt** opens Prompt Inspector Pro. Review canonical and projected messages, parameter provenance, activation, macro events, budget selections and OMP contracts. **Compare** runs both choices against the same branch and draft without dispatch. **History** shows pinned evidence. Exact historical messages are available while the artifact is retained in local memory. **Export → Prepare redacted export** previews the local metadata-only JSON.

**Native** applies Tavern's supported activation and protocol rules, including structural Continue guards. **Compatibility** follows the verified source order, trigger, placement and postfix subset. Use the comparison view to check the current scope and mode. [Compatibility findings](COMPATIBILITY_MATRIX.md)

In **Settings → Appearance → OMP presentation**, use **Diegetic presentation** to switch between **Unified** and **Immersive**. Both show the same parsed content. The appearance controls also expose raw response, Nexus expansion, panel density and tracker visibility. Raw text remains available for checking unsupported or malformed structures. World State and Nexus display claims made in the response. They are not stored as facts of the world. [Automatic memory](OPERATIONS.md#automatic-memory) keeps its own summaries and facts. Persistent world simulation and retrieval across chats are future work.

If compilation is blocked, check the translated diagnostics and the identified module or budget. Select a valid saved revision and scope, check the model's supported roles and parameters, and resolve unsupported template syntax explicitly in a new revision. Send a new user turn when Native Continue reports a complete footer. For an ambiguous or incompatible prefix, use a reviewed alternative or regenerate.

## Connect and disconnect

In **API Connections**, select the saved connection. With a model and its key saved, it is connected by default and comes back after a restart. **Connected** shows local permission; sending a message, loading the model list or running **Test connection** makes a network request.

**Optional limits** offers optional limits and per-message review for diagnostics. **Generation** controls whether provider-exposed reasoning is shown transiently. Use **Stop** to cancel and review any retained partial before accepting or resuming it. Selecting an existing swipe is local. Open the header connection indicator to **Disconnect**, or choose **No AI connected** to stop using any connection. [Owner checklist](PHASE_3_MANUAL_CHECKLIST.md)
