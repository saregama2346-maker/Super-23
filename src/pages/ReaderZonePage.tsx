import React, { useEffect, useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { Check, Eye, Lock, MessageSquare, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useUniverse } from '../context/UniverseContext';
import { sha256Hex } from '../data/canonicalCatalogue';
import type { ReaderPoll } from '../types';

export const ReaderZonePage: React.FC = () => {
  const {
    user,
    isCreator,
    theories,
    polls,
    challenges,
    catalogue,
    signInWithGoogle,
    reloadAllData,
    isUsingFallbackCatalogue,
  } = useUniverse();

  // Theory / Feedback form state
  const [category, setCategory] = useState<'THEORY' | 'FEEDBACK'>('THEORY');
  const [relatedVolume, setRelatedVolume] = useState('Vol. 01 — The Lost Identity');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [hasSpoilers, setHasSpoilers] = useState(false);
  const [submittingTheory, setSubmittingTheory] = useState(false);
  const [theoryFeedback, setTheoryFeedback] = useState<string | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>(
    {},
  );

  // Poll votes state
  const [votedOptions, setVotedOptions] = useState<Record<string, string>>({});
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);

  // Mystery challenge state
  const [challengeInputs, setChallengeInputs] = useState<Record<string, string>>({});
  const [challengeResults, setChallengeResults] = useState<
    Record<string, 'correct' | 'incorrect' | null>
  >({});
  const [shownHints, setShownHints] = useState<Record<string, boolean>>({});

  // Check if current signed-in user already voted in polls
  useEffect(() => {
    let active = true;
    async function loadUserVotes() {
      if (!user || isUsingFallbackCatalogue) {
        setVotedOptions({});
        return;
      }
      const nextVotes: Record<string, string> = {};
      for (const poll of polls) {
        try {
          const voteSnap = await getDoc(
            doc(db, 'polls', poll.id, 'votes', user.uid),
          );
          if (voteSnap.exists()) {
            const data = voteSnap.data() as { optionId: string };
            nextVotes[poll.id] = data.optionId;
          }
        } catch {
          // Ignore individual lookup issues
        }
      }
      if (active) setVotedOptions(nextVotes);
    }
    void loadUserVotes();
    return () => {
      active = false;
    };
  }, [isUsingFallbackCatalogue, polls, user]);

  const handleSubmitTheory = async (e: React.FormEvent) => {
    e.preventDefault();
    setTheoryFeedback(null);

    if (!user) {
      setTheoryFeedback('Please sign in with Google to submit a theory or feedback.');
      return;
    }

    const cleanTitle = title.trim().slice(0, 140);
    const cleanBody = body.trim().slice(0, 2000);
    if (cleanTitle.length < 2 || cleanBody.length < 5) {
      setTheoryFeedback(
        'Please enter a title (at least 2 characters) and message (at least 5 characters).',
      );
      return;
    }

    setSubmittingTheory(true);
    const id = `theory-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = serverTimestamp();

    try {
      await setDoc(doc(db, 'readerTheories', id), {
        id,
        authorId: user.uid,
        authorName: (user.displayName || user.email || 'Reader').slice(0, 80),
        category,
        relatedVolume: relatedVolume.slice(0, 100),
        title: cleanTitle,
        body: cleanBody,
        hasSpoilers,
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      });

      setTitle('');
      setBody('');
      setHasSpoilers(false);
      setTheoryFeedback('Published to Reader Zone.');
      await reloadAllData();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `readerTheories/${id}`);
      } catch (wrapped) {
        setTheoryFeedback(
          wrapped instanceof Error ? wrapped.message : 'Submission failed.',
        );
      }
    } finally {
      setSubmittingTheory(false);
    }
  };

  const handleDeleteTheory = async (theoryId: string) => {
    try {
      await deleteDoc(doc(db, 'readerTheories', theoryId));
      await reloadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `readerTheories/${theoryId}`);
    }
  };

  const handleVote = async (poll: ReaderPoll, optionId: string) => {
    setPollError(null);
    if (!user) {
      setPollError('Please sign in with Google to cast a verified vote.');
      return;
    }
    if (isUsingFallbackCatalogue) {
      setPollError(
        'Polls require Firestore initialization by the creator before recording live votes.',
      );
      return;
    }
    if (votedOptions[poll.id]) return;

    setVotingPollId(poll.id);
    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();
      const nextCounts = {
        ...poll.voteCounts,
        [optionId]: (poll.voteCounts[optionId] || 0) + 1,
      };

      batch.set(doc(db, 'polls', poll.id, 'votes', user.uid), {
        userId: user.uid,
        optionId,
        createdAt: now,
      });

      batch.update(doc(db, 'polls', poll.id), {
        voteCounts: nextCounts,
        totalVotes: poll.totalVotes + 1,
        updatedAt: now,
      });

      await batch.commit();
      setVotedOptions((prev) => ({ ...prev, [poll.id]: optionId }));
      await reloadAllData();
    } catch (err) {
      setPollError(
        err instanceof Error ? err.message : 'Unable to record poll vote.',
      );
    } finally {
      setVotingPollId(null);
    }
  };

  const handleCheckChallenge = async (challengeId: string, expectedHash: string) => {
    const guess = challengeInputs[challengeId] || '';
    if (!guess.trim()) return;
    const digest = await sha256Hex(guess);
    setChallengeResults((prev) => ({
      ...prev,
      [challengeId]: digest === expectedHash ? 'correct' : 'incorrect',
    }));
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
      <div className="border-b border-[#F4F1EA]/10 pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-mono tracking-widest uppercase text-[#B91C1C]">
            Community &amp; Discourse
          </p>
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F4F1EA]">
            Reader Zone
          </h1>
          <p className="text-sm text-[#A8A29E] max-w-2xl leading-relaxed">
            Discuss theories, submit reader feedback, vote in official polls, and
            test your deduction in mystery challenges.
          </p>
        </div>

        <div>
          {user ? (
            <p className="text-xs font-mono text-[#A8A29E]">
              Signed in as <span className="text-[#F4F1EA]">{user.email}</span>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer"
            >
              Sign in with Google to Participate
            </button>
          )}
        </div>
      </div>

      {/* Polls & Mystery Challenges */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Polls */}
        <section className="lg:col-span-6 space-y-5">
          <div className="border-b border-[#F4F1EA]/10 pb-3">
            <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
              Reader Polls
            </h2>
          </div>

          {pollError && (
            <div className="border border-[#B91C1C]/40 bg-[#991B1B]/15 p-3 text-xs text-[#F4F1EA]">
              {pollError}
            </div>
          )}

          {polls.map((poll) => {
            const myVote = votedOptions[poll.id];
            return (
              <div
                key={poll.id}
                className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
              >
                <div className="flex items-center justify-between text-xs font-mono text-[#A8A29E]">
                  <span>{poll.isActive ? 'OPEN POLL' : 'CLOSED'}</span>
                  <span className="tabular-nums">{poll.totalVotes} votes</span>
                </div>
                <h3 className="font-editorial text-2xl font-medium text-[#F4F1EA]">
                  {poll.question}
                </h3>

                <div className="space-y-2.5">
                  {poll.options.map((opt) => {
                    const count = poll.voteCounts?.[opt.id] || 0;
                    const pct =
                      poll.totalVotes > 0
                        ? Math.round((count / poll.totalVotes) * 100)
                        : 0;
                    const selected = myVote === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!poll.isActive || Boolean(myVote) || votingPollId === poll.id}
                        onClick={() => void handleVote(poll, opt.id)}
                        className={`w-full text-left border p-3 transition-colors relative overflow-hidden cursor-pointer disabled:cursor-default ${
                          selected
                            ? 'border-[#B91C1C] bg-[#0E0E10]'
                            : 'border-[#F4F1EA]/12 bg-[#0E0E10] hover:border-[#F4F1EA]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between text-sm relative z-10">
                          <span className="text-[#F4F1EA] flex items-center gap-2">
                            {selected && (
                              <Check
                                className="w-3.5 h-3.5 text-[#B91C1C]"
                                aria-hidden="true"
                              />
                            )}
                            {opt.label}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-[#A8A29E]">
                            {pct}% ({count})
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* Mystery Challenges */}
        <section className="lg:col-span-6 space-y-5">
          <div className="border-b border-[#F4F1EA]/10 pb-3">
            <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
              Mystery Challenges
            </h2>
          </div>

          {challenges.map((ch) => {
            const result = challengeResults[ch.id];
            return (
              <div
                key={ch.id}
                className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
              >
                <div className="flex items-center justify-between text-xs font-mono text-[#A8A29E]">
                  <span className="text-[#B91C1C]">{ch.code}</span>
                  <span>DEDUCTION TEST</span>
                </div>
                <h3 className="font-editorial text-2xl font-medium text-[#F4F1EA]">
                  {ch.title}
                </h3>
                <p className="text-sm text-[#A8A29E] leading-relaxed">{ch.prompt}</p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={challengeInputs[ch.id] || ''}
                    onChange={(e) =>
                      setChallengeInputs((prev) => ({
                        ...prev,
                        [ch.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter answer..."
                    aria-label={`Answer for ${ch.title}`}
                    className="flex-1 px-3.5 py-2.5 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#B91C1C]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCheckChallenge(ch.id, ch.answerHash)}
                    className="px-5 py-2.5 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Verify Answer
                  </button>
                </div>

                {result === 'correct' && (
                  <p className="text-xs font-mono text-[#F4F1EA]">
                    Verified — Record match confirmed.
                  </p>
                )}
                {result === 'incorrect' && (
                  <p className="text-xs font-mono text-[#B91C1C]">
                    No match found. Re-examine the dossier and try again.
                  </p>
                )}

                {ch.hint && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setShownHints((prev) => ({
                          ...prev,
                          [ch.id]: !prev[ch.id],
                        }))
                      }
                      className="text-xs font-mono text-[#A8A29E] hover:text-[#F4F1EA] cursor-pointer"
                    >
                      {shownHints[ch.id] ? 'Hide Hint' : 'Show Hint'}
                    </button>
                    {shownHints[ch.id] && (
                      <p className="text-xs text-[#A8A29E] mt-2 italic">{ch.hint}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>

      {/* Reader Theories & Feedback */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-6 border-t border-[#F4F1EA]/10">
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-1">
            <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
              Submit Theory or Feedback
            </h2>
            <p className="text-xs text-[#A8A29E]">
              Submissions are saved to Cloud Firestore and visible to all readers.
            </p>
          </div>

          <form
            onSubmit={handleSubmitTheory}
            className="border border-[#F4F1EA]/12 bg-[#161619] p-6 space-y-4"
          >
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCategory('THEORY')}
                className={`py-2 text-xs font-medium border cursor-pointer ${
                  category === 'THEORY'
                    ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                    : 'bg-[#0E0E10] border-[#F4F1EA]/12 text-[#A8A29E]'
                }`}
              >
                Reader Theory
              </button>
              <button
                type="button"
                onClick={() => setCategory('FEEDBACK')}
                className={`py-2 text-xs font-medium border cursor-pointer ${
                  category === 'FEEDBACK'
                    ? 'bg-[#B91C1C] border-[#B91C1C] text-[#F4F1EA]'
                    : 'bg-[#0E0E10] border-[#F4F1EA]/12 text-[#A8A29E]'
                }`}
              >
                Reader Feedback
              </button>
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1.5">
                Related Volume or Arc
              </label>
              <select
                value={relatedVolume}
                onChange={(e) => setRelatedVolume(e.target.value)}
                className="w-full px-3 py-2 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
              >
                <option value="General Universe">General Universe</option>
                {catalogue
                  .filter((c) => c.category === 'volume')
                  .map((v) => (
                    <option
                      key={v.id}
                      value={`Vol. ${String(v.number).padStart(2, '0')} — ${v.title}`}
                    >
                      Vol. {String(v.number).padStart(2, '0')} — {v.title}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1.5">
                Headline
              </label>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summarize your theory or feedback..."
                className="w-full px-3.5 py-2.5 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-[#A8A29E] mb-1.5">
                Analysis / Message (max 2,000 chars)
              </label>
              <textarea
                rows={4}
                maxLength={2000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write your notes here..."
                className="w-full px-3.5 py-2.5 bg-[#0E0E10] border border-[#F4F1EA]/15 text-sm text-[#F4F1EA]"
                required
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#A8A29E] cursor-pointer">
              <input
                type="checkbox"
                checked={hasSpoilers}
                onChange={(e) => setHasSpoilers(e.target.checked)}
                className="accent-[#B91C1C]"
              />
              <span>Contains potential plot spoilers</span>
            </label>

            {theoryFeedback && (
              <p className="text-xs font-mono text-[#F4F1EA]">{theoryFeedback}</p>
            )}

            <button
              type="submit"
              disabled={submittingTheory}
              className="w-full py-3 bg-[#B91C1C] hover:bg-[#991B1B] text-[#F4F1EA] text-xs font-medium uppercase tracking-wider disabled:opacity-50 cursor-pointer"
            >
              {submittingTheory ? 'Publishing...' : 'Publish to Reader Zone'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center justify-between border-b border-[#F4F1EA]/10 pb-3">
            <h2 className="font-editorial text-3xl font-semibold text-[#F4F1EA]">
              Community Theories &amp; Notes
            </h2>
            <span className="text-xs font-mono text-[#A8A29E] tabular-nums">
              {theories.length} entries
            </span>
          </div>

          {theories.length === 0 ? (
            <div className="border border-[#F4F1EA]/12 bg-[#161619] p-10 text-center space-y-2">
              <MessageSquare
                className="w-6 h-6 text-[#A8A29E] mx-auto"
                aria-hidden="true"
              />
              <p className="font-editorial text-2xl text-[#F4F1EA]">
                No reader theories posted yet
              </p>
              <p className="text-sm text-[#A8A29E]">
                Sign in with Google to share the first theory or feedback note.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {theories.map((th) => {
                const canDelete =
                  isCreator || (user && user.uid === th.authorId);
                const spoilerOpen = Boolean(revealedSpoilers[th.id]);
                return (
                  <article
                    key={th.id}
                    className="border border-[#F4F1EA]/12 bg-[#161619] p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3 text-xs font-mono text-[#A8A29E]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[#B91C1C]">{th.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{th.relatedVolume}</span>
                        <span aria-hidden="true">·</span>
                        <span>{th.authorName}</span>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          aria-label="Delete entry"
                          onClick={() => void handleDeleteTheory(th.id)}
                          className="text-[#A8A29E] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <h3 className="font-editorial text-2xl font-medium text-[#F4F1EA]">
                      {th.title}
                    </h3>

                    {th.hasSpoilers && !spoilerOpen ? (
                      <div className="border border-[#F4F1EA]/12 bg-[#0E0E10] p-4 flex items-center justify-between gap-4">
                        <span className="inline-flex items-center gap-2 text-xs font-mono text-[#B91C1C]">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Marked as containing spoilers</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilers((p) => ({ ...p, [th.id]: true }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F1EA] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reveal</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-[#A8A29E] leading-relaxed whitespace-pre-line">
                        {th.body}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
