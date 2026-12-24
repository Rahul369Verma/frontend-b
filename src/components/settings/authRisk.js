/** What changing a sign-in setting risks, said at the control (CLAUDE.md: risky changes show the risk). */
export const AUTH_RISK = {
    session_days: (v, d) => (v > d ? `Longer than the default ${d} days: a lost or shared computer stays signed in longer.` : null),
    login_attempts_per_min: (v, d) => (v > d ? `More than the default ${d}: someone guessing passwords gets more tries a minute.` : null),
    login_lock_min: (v, d) => (v < d ? `Shorter than the default ${d} minutes: a guesser waits less between rounds.` : null),
    password_min_length: (v, d) => (v < d ? `Shorter than the default ${d}: weaker passwords are accepted. Existing passwords keep working either way.` : null),
    env_password_login: (v) => (v === false ? 'Off: the server\'s LOGIN_PASSWORD no longer signs anyone in. If the owner\'s own password is lost, only someone with database access can reset it.' : null),
};

