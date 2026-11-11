export interface QuizQuestion { id: string; prompt: string; options: string[]; answer: number; explanation: string }
export interface Topic { id: string; title: string; subtitle: string; facts: { heading: string; body: string }[]; quiz: QuizQuestion[] }

const q = (id: string, prompt: string, options: string[], answer: number, explanation: string): QuizQuestion => ({ id, prompt, options, answer, explanation })

export const topics: Topic[] = [
  {
    id: 'versions', title: 'Protocol versions', subtitle: 'Version strings are contracts, not feature guesses.',
    facts: [
      { heading: 'Pin the live baseline', body: 'The local MCP transport uses one SDK-pinned protocol version; the registry fixture list is a separate compatibility exercise.' },
      { heading: 'Compare declared support', body: 'Select a version only from the intersection explicitly declared by both peers. No shared version means no connection.' },
      { heading: 'Show the selected value', body: 'Persist and display the negotiated version with every invocation so the operator can diagnose compatibility.' },
    ],
    quiz: [
      q('v1', 'What is the safe outcome when peers declare no shared protocol version?', ['Connect using the newest server version anyway', 'Refuse the connection and report mismatch', 'Strip unsupported fields and continue', 'Retry with an empty version'], 1, 'No shared version is a compatibility failure; do not silently downgrade semantics.'),
      q('v2', 'Which value should the operator see after a successful negotiation?', ['Only the client maximum', 'Only the server name', 'The selected shared protocol version', 'The API correlation ID'], 2, 'The selected version is the contract actually used by that session.'),
      q('v3', 'What makes a protocol version list useful?', ['It is inferred from server title', 'It is declared by each peer', 'It is guessed from tool names', 'It is copied from the UI'], 1, 'Compatibility requires explicit peer declarations.'),
      q('v4', 'Does a REST compatibility report perform an MCP handshake?', ['Yes, always', 'Only when a server is offline', 'No, the report is deterministic metadata analysis', 'Only for legacy servers'], 2, 'The lab labels manifest analysis separately from the live official SDK session.'),
      q('v5', 'Why pin the live SDK and protocol baseline?', ['To hide server metadata', 'To make runtime behavior reproducible', 'To accept every version', 'To avoid validation'], 1, 'Pinned versions make behavior testable and prevent accidental contract drift.'),
      q('v6', 'What should happen to an unrecognized version declaration?', ['Assume it is newer', 'Treat it as a wildcard', 'Reject it with a stable error', 'Remove it from the list'], 2, 'Unknown versions need explicit implementation support before negotiation.'),
      q('v7', 'Which statement is accurate about version strings?', ['They guarantee identical capabilities', 'They are one input to compatibility, not the whole result', 'They grant authorization', 'They replace schema validation'], 1, 'A shared version does not guarantee that required capabilities exist.'),
    ],
  },
  {
    id: 'lifecycle', title: 'Initialization lifecycle', subtitle: 'Initialize first, then inspect the negotiated session.',
    facts: [
      { heading: 'Establish before use', body: 'MCP clients initialize a session before invoking tools, reading resources or fetching prompts.' },
      { heading: 'Validate the response', body: 'Check the negotiated protocol version and declared capabilities before exposing operations to a workflow.' },
      { heading: 'Close deliberately', body: 'Timeouts, cancellations and shutdown must close the session without leaving work or transport state ambiguous.' },
    ],
    quiz: [
      q('l1', 'What should precede MCP capability use?', ['A browser redirect', 'Session initialization and negotiation', 'A maintenance booking', 'A prompt completion'], 1, 'Initialize before using a session capability.'),
      q('l2', 'What does initialization establish?', ['A database password', 'Protocol and session capabilities', 'A user approval', 'A repair estimate'], 1, 'Initialization establishes the protocol session contract.'),
      q('l3', 'When should a client expose discovered operations?', ['Before server initialization', 'After validating the negotiated session and policy', 'After a timeout', 'Only after restart'], 1, 'The host validates the session and policy before routing operations.'),
      q('l4', 'What should a timeout handler do?', ['Retry without a bound', 'Return actionable state and close/cancel safely', 'Log the secret', 'Claim the operation succeeded'], 1, 'Bounded timeout and cleanup avoid ambiguous sessions.'),
      q('l5', 'Which layer owns user-facing approval?', ['The transport framing', 'The application host and UI', 'A tool description', 'The protocol version string'], 1, 'The host retains orchestration and approval responsibility.'),
      q('l6', 'Why verify the negotiated version?', ['It is decorative metadata', 'The peer may not accept the requested version', 'It chooses the tenant', 'It creates an audit record automatically'], 1, 'The session response is the evidence of the selected protocol.'),
      q('l7', 'Which is a sound shutdown behavior?', ['Leave child processes untracked', 'Close the session and propagate cancellation', 'Repeat initialize until success', 'Ignore transport failures'], 1, 'Explicit cleanup and cancellation are part of lifecycle correctness.'),
    ],
  },
  {
    id: 'discovery', title: 'Capability discovery', subtitle: 'Discover actual tools, resources and prompts from the server.',
    facts: [
      { heading: 'Treat discovery as runtime data', body: 'The live capability explorer is populated from the official MCP session, not a hard-coded UI list.' },
      { heading: 'Validate descriptors', body: 'Compare discovered names and schemas with the approved registry before enabling calls.' },
      { heading: 'Keep policy in the host', body: 'Server discovery describes available operations; the host still enforces role, workspace and approval policy.' },
    ],
    quiz: [
      q('d1', 'Where does the live capability explorer get its entries?', ['A static screenshot', 'The initialized MCP server', 'The quiz data', 'Browser local storage'], 1, 'The backend discovers tools, resources and prompts through the official MCP SDK.'),
      q('d2', 'What should the host do with an unregistered capability?', ['Call it once', 'Reject it as a provider contract mismatch', 'Expose it to every user', 'Infer its schema'], 1, 'Unknown capabilities must not silently become callable.'),
      q('d3', 'What does a capability descriptor not do?', ['Describe a schema', 'Name a capability', 'Grant user authorization', 'Describe a resource'], 2, 'Authorization remains a server-side host responsibility.'),
      q('d4', 'Which MCP surfaces appear in this lab?', ['Tools only', 'Tools, resource and prompt', 'REST and SQL only', 'Events only'], 1, 'The connected vehicle server demonstrates all three declared surfaces.'),
      q('d5', 'Why compare discovered schemas with an approved registry?', ['To reduce UI text', 'To detect drift or unexpected operations', 'To negotiate a database', 'To mask vehicle IDs'], 1, 'Contract comparison catches capability drift before invocation.'),
      q('d6', 'Can a UI-hidden tool be considered protected?', ['Yes', 'No, backend policy is required', 'Only for admins', 'Only when the server is local'], 1, 'Visibility is not an authorization control.'),
      q('d7', 'When can capability discovery change?', ['Only at application build time', 'Across server versions and registrations', 'Never', 'Only after browser refresh'], 1, 'Discovery is runtime data and should be monitored for drift.'),
    ],
  },
  {
    id: 'compatibility', title: 'Compatibility matrix', subtitle: 'Version overlap and capability overlap are separate checks.',
    facts: [
      { heading: 'Two dimensions', body: 'A shared protocol version is necessary but may not provide the tools a workflow requires.' },
      { heading: 'Report capability gaps', body: 'The report names missing required capabilities instead of presenting a misleading green connection state.' },
      { heading: 'Use truthful labels', body: 'Fixture matrix results are metadata analysis; only the live server row is backed by an actual SDK session.' },
    ],
    quiz: [
      q('c1', 'A client and server share a version but lack a required tool. What is the result?', ['Fully compatible', 'Protocol-compatible but workflow-incompatible', 'A forced downgrade', 'An authorization grant'], 1, 'Required capability availability is a distinct compatibility dimension.'),
      q('c2', 'What is a compatibility matrix for?', ['Replacing initialization', 'Comparing explicit version and capability contracts', 'Storing secrets', 'Choosing a vehicle owner'], 1, 'The matrix makes declared contract differences visible.'),
      q('c3', 'What should a missing required capability report include?', ['Only a green badge', 'The missing capability name and reason', 'A stack trace', 'A guessed substitute'], 1, 'Actionable missing-capability reporting supports safe integration decisions.'),
      q('c4', 'Are all rows in the lab live handshakes?', ['Yes', 'No, fixture rows are deterministic manifest analysis', 'Only the legacy row', 'Only if compatible'], 1, 'The UI distinguishes fixture metadata from the actual live SDK connection.'),
      q('c5', 'Can protocol overlap alone prove a workflow is usable?', ['Yes', 'No', 'Only with prompts', 'Only for resource reads'], 1, 'The workflow also depends on the required capability set and authorization.'),
      q('c6', 'Who should own compatibility metadata?', ['An explicitly registered server owner', 'The browser cache', 'The end user', 'A tool result'], 0, 'Registration ownership makes version and capability contracts auditable.'),
      q('c7', 'What state should an unsupported peer receive?', ['Successful but empty result', 'Stable incompatible status', 'Synthetic data anyway', 'Silent fallback'], 1, 'Clear incompatibility is safer than pretending the operation is available.'),
    ],
  },
  {
    id: 'feature-negotiation', title: 'Feature negotiation', subtitle: 'A negotiated protocol does not imply every optional feature exists.',
    facts: [
      { heading: 'Separate feature flags', body: 'Capabilities may be absent, disabled by workspace policy or unsupported by a server release.' },
      { heading: 'Do not infer semantics', body: 'Never emulate an unavailable operation by changing request meaning or dropping required fields.' },
      { heading: 'Degrade intentionally', body: 'A workflow may continue only when its required capability set remains satisfied and the result explains limitations.' },
    ],
    quiz: [
      q('f1', 'Does a newer shared protocol guarantee every optional feature?', ['Yes', 'No', 'Only for prompts', 'Only for resources'], 1, 'Protocol version and feature presence are distinct.'),
      q('f2', 'What should happen when a capability is disabled by workspace policy?', ['Invoke anyway', 'Reject the call at the backend', 'Hide the audit event', 'Change the protocol'], 1, 'Workspace policy must be enforced server-side.'),
      q('f3', 'What is a semantic downgrade?', ['Selecting a declared shared version', 'Changing or dropping operation meaning to force a call', 'Displaying a capability list', 'A safe refusal'], 1, 'Silent semantic changes can corrupt behavior and must not be used.'),
      q('f4', 'When may an optional feature be unavailable?', ['Only during startup', 'By server release or local policy', 'Never', 'Only to owners'], 1, 'Capabilities can vary across releases and workspace policies.'),
      q('f5', 'How should a workflow handle a missing optional feature?', ['Fail every request', 'Use a documented alternate path if its requirements are met', 'Silently fake a response', 'Call an unregistered tool'], 1, 'Degradation must be explicit, bounded and semantically valid.'),
      q('f6', 'Who decides whether a tool is allowed for an actor?', ['Tool title', 'Server-side authorization policy', 'Protocol version', 'The browser'], 1, 'Trusted server context enforces role and workspace permissions.'),
      q('f7', 'Why surface server capability status?', ['It looks technical', 'It distinguishes unavailable, disabled and usable operations', 'It replaces tests', 'It hides unsupported versions'], 1, 'Status context makes degraded behavior explainable.'),
    ],
  },
  {
    id: 'failures', title: 'Failure and retry', subtitle: 'Bound retries, preserve context and make failure state inspectable.',
    facts: [
      { heading: 'Stable categories', body: 'User-facing failures include a safe category, retryability and correlation ID, never raw stack traces.' },
      { heading: 'Retry only when safe', body: 'Use bounded retries for transient reads; mutations need idempotency and approval snapshots.' },
      { heading: 'Record what happened', body: 'Persist protocol version, request ID, invocation outcome and trace reference for diagnosis.' },
    ],
    quiz: [
      q('r1', 'What should an error response expose?', ['A stack trace', 'Stable category, safe message and correlation ID', 'A database password', 'Only HTTP 500'], 1, 'Safe error categories help users and operators act without leaking internals.'),
      q('r2', 'Which operation is safest to retry automatically?', ['An unkeyed booking write', 'A bounded idempotent read', 'Any approval', 'A failed unknown tool'], 1, 'Retry policy depends on operation semantics and idempotency.'),
      q('r3', 'Why persist the protocol version with an invocation?', ['For decoration', 'To correlate behavior with its negotiated contract', 'To authorize the user', 'To select a workspace'], 1, 'Version metadata aids audit and compatibility troubleshooting.'),
      q('r4', 'What limits retry loops?', ['Unbounded recursion', 'Backoff, attempt cap and deadline', 'Browser reload', 'Changing the request ID'], 1, 'Retries need explicit bounds and cancellation.'),
      q('r5', 'What should a failed booking preserve?', ['No record', 'Approval and correlation context', 'Only a success badge', 'Raw secrets'], 1, 'History should retain a safe, inspectable audit trail.'),
      q('r6', 'What does an idempotency key protect?', ['Protocol parsing', 'Duplicate effects for the same request', 'Capability discovery', 'Resource freshness'], 1, 'Idempotency prevents duplicate writes when a request is retried.'),
      q('r7', 'Should a retry silently change protocol versions?', ['Yes', 'No, require an explicit compatibility decision', 'Only for writes', 'Only on timeout'], 1, 'Changing protocol contract is not a transparent retry strategy.'),
    ],
  },
  {
    id: 'rollout', title: 'Safe rollout', subtitle: 'Compatibility evidence belongs in tests, telemetry and change review.',
    facts: [
      { heading: 'Test contracts at boundaries', body: 'Cover initialization, discovery, version overlap, missing capabilities and unsupported peers.' },
      { heading: 'Stage server changes', body: 'Publish an explicit compatibility matrix and canary against representative client profiles.' },
      { heading: 'Keep ownership visible', body: 'Server owner, status, supported versions and actual live-session version are inspectable.' },
    ],
    quiz: [
      q('o1', 'Which test belongs in a protocol compatibility suite?', ['Only a screenshot check', 'Initialization and version mismatch cases', 'Only CSS snapshots', 'None'], 1, 'Protocol tests should exercise negotiation boundaries and error behavior.'),
      q('o2', 'What should a server rollout publish?', ['A hidden downgrade', 'Supported versions, capabilities and owner', 'Only release date', 'A browser token'], 1, 'Explicit ownership and contract metadata enable integration review.'),
      q('o3', 'Why canary client profiles?', ['To bypass auth', 'To catch incompatibility before broad rollout', 'To change user permissions', 'To skip telemetry'], 1, 'Representative client profiles reveal contract breakage early.'),
      q('o4', 'Which signal helps diagnose version regressions?', ['Selected protocol and compatibility status', 'Color theme', 'User-agent string only', 'No logs'], 0, 'Record the selected protocol and connection state with traces.'),
      q('o5', 'What should happen if discovery unexpectedly changes?', ['Accept every tool', 'Fail closed and flag provider contract drift', 'Delete history', 'Hide it from admins'], 1, 'Unreviewed capability drift should not become an automatic authority expansion.'),
      q('o6', 'What is the live server row evidence of?', ['Only a fixture manifest', 'An actual current SDK discovery session', 'A future server guarantee', 'A formal certification'], 1, 'The interface labels actual SDK discovery separately from fixture compatibility analysis.'),
      q('o7', 'Does passing the lab mean formal MCP certification?', ['Yes', 'No, it is a learning implementation and test suite', 'Only for modern clients', 'Only with Docker'], 1, 'The project is a synthetic learning environment, not a certification claim.'),
    ],
  },
]
