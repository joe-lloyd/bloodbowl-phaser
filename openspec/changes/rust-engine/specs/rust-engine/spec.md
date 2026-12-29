## ADDED Requirements

### Requirement: The Rust engine behaves like the engine it replaces

For every recorded match, the Rust engine SHALL produce the same state checksum as the TypeScript engine after every command.

#### Scenario: A recorded match

- **WHEN** the Rust engine starts from a recording's teams and seed and runs its commands in order
- **THEN** the checksum after each command equals the recorded one

#### Scenario: A difference

- **WHEN** a checksum differs
- **THEN** the replay stops and names the match, the command and the parts of the state that differ

### Requirement: A match can be copied at any moment

The Rust engine SHALL allow a copy of a match in any state, including one that waits for a coach's decision, and a copy SHALL play on without affecting the original.

#### Scenario: Copy during a decision

- **WHEN** a match waits for a block result and is copied
- **THEN** each copy accepts its own answer and continues

### Requirement: Saved and online matches survive the switch

A match saved or started online by the TypeScript engine SHALL continue on the Rust engine.

#### Scenario: An old save

- **WHEN** a coach resumes a match saved before the switch
- **THEN** the match opens with the same board, score and dice

### Requirement: The house rules for Rust hold

The Rust workspace SHALL pass `cargo xtask check` on every pull request.

#### Scenario: A rule is broken

- **WHEN** a change breaks a layer, a size or complexity limit, or leaves a function that can crash
- **THEN** CI fails and names the rule
