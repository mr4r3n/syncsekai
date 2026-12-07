/**
 * Why a progress is being sent to a tracker. The same call is made for three different reasons and the
 * rewatch rules must not treat them alike:
 *
 * - 'scrobble': a play detected on a media server. Episode 1 of a completed anime restarts it as a rewatch,
 *   and a loose episode of a completed anime (episode 3 of 12) changes nothing, but its rating still goes through.
 * - 'edit': the user changed their list by hand (the catalog). Episode 1 of a completed anime restarts it,
 *   but nothing the user asked for is ignored: a rating, or a progress that is not episode 1, is saved as sent.
 * - 'revert': the history takes a scrobble back. It sets exactly what is asked (the status goes back from
 *   completed too, when the last episode is taken back), with no rewatch rules.
 */
export type ProgressMode = 'scrobble' | 'edit' | 'revert';
