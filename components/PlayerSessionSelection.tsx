"use client";
import { getSelectablePlayers } from "@/app/(generic)/session/create/action";
import { Player } from "@/components/SessionForm";
import PlayerInput, { PlayerInputHandle } from "@/components/PlayerInput";
import ScoreInput from "@/components/ScoreInput";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Crown,
  Ghost,
  GripVertical,
  Link2,
  Loader2,
  Minus,
  Plus,
  Skull,
  Trophy,
  X,
} from "lucide-react";
import React, { Fragment, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { computePositions } from "@/utils/sessionLog";
import { moveCard, removeCard } from "@/utils/tieLinks";
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface CountStepperProps {
  count: number;
  onAdd: () => void;
  onRemove: () => void;
  addLabel: string;
  removeLabel: string;
}

interface PlayerSessionSelectionProps {
  selectablePlayers: Awaited<ReturnType<typeof getSelectablePlayers>>[number][];
  players: Player[];
  setPlayers: React.Dispatch<React.SetStateAction<Player[]>>;
  submitted?: boolean;
  teamMode?: boolean;
  coop?: boolean;
  isSolo?: boolean;
}

const makeBlankPlayer = (teamId?: string | null): Player => ({
  id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
  profileId: 0,
  firstName: "",
  lastName: "",
  username: "",
  groupId: "",
  profilePic: "",
  isAnonymous: false,
  score: null,
  isWinner: false,
  tiedWithAbove: false,
  teamId: teamId ?? null,
});

// A draggable card. Dragging starts only from the handle it renders: click and
// drag on desktop, long-press on touch, Space then arrows on a keyboard.
const SortableCard = ({
  id,
  highlight,
  children,
}: {
  id: string;
  // The dragged card would join a tie where it is now
  highlight: boolean;
  children: (handle: React.ReactNode) => React.ReactNode;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "rounded-md",
        isDragging && "relative z-30 shadow-lg",
        isDragging && highlight && "ring-2 ring-accent-2",
      )}
    >
      {children(
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label="Drag to change finishing position"
          className="absolute bottom-1.5 left-1.5 z-20 flex h-7 w-7 cursor-grab touch-manipulation select-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing [-webkit-touch-callout:none]"
        >
          <GripVertical className="h-4 w-4" />
        </button>,
      )}
    </div>
  );
};

// The link between two neighbouring cards: tap to tie them, or to untie
const TieLink = ({
  tied,
  hidden,
  onToggle,
}: {
  tied: boolean;
  hidden: boolean;
  onToggle: () => void;
}) => (
  <div
    className={cn(
      "relative flex h-7 items-center",
      tied ? "pl-8" : "justify-center",
      hidden && "invisible",
    )}
  >
    {tied && (
      <span
        aria-hidden
        className="absolute inset-y-0 left-[1.1rem] w-0.5 bg-accent-2"
      />
    )}
    <button
      type="button"
      aria-pressed={tied}
      aria-label={
        tied ? "Untie from the card above" : "Tie with the card above"
      }
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold transition-colors",
        tied
          ? "bg-accent-2/25 text-[oklch(45%_0.08_203)] hover:bg-accent-2/40 dark:text-accent-2"
          : "border border-dashed border-muted-foreground/40 text-muted-foreground hover:border-foreground/50 hover:text-foreground",
      )}
    >
      <Link2 className="size-3.5" />
      {tied ? "Tied" : "Tie"}
      {tied && <X className="size-3" />}
    </button>
  </div>
);

const CountStepper = ({
  count,
  onAdd,
  onRemove,
  addLabel,
  removeLabel,
}: CountStepperProps) => {
  return (
    <div className="inline-flex w-fit -space-x-px rounded-md shadow-xs rtl:space-x-reverse">
      <Button
        variant="outline"
        type="button"
        size="icon"
        className="rounded-none rounded-l-md shadow-none focus-visible:z-10"
        onClick={onRemove}
        disabled={count <= 1}
      >
        <Minus className="w-4 h-4" />
        <span className="sr-only">{removeLabel}</span>
      </Button>
      <span className="bg-background dark:border-input dark:bg-input/30 flex items-center border px-3 text-sm font-medium">
        {count}
      </span>
      <Button
        variant="outline"
        type="button"
        size="icon"
        className="rounded-none rounded-r-md shadow-none focus-visible:z-10"
        onClick={onAdd}
      >
        <Plus className="w-4 h-4" />
        <span className="sr-only">{addLabel}</span>
      </Button>
    </div>
  );
};

const PlayerSessionSelection = ({
  selectablePlayers,
  players,
  setPlayers,
  submitted = false,
  teamMode = false,
  coop = false,
  isSolo = false,
}: PlayerSessionSelectionProps) => {
  const { pending } = useFormStatus();
  const pathname = usePathname();
  const router = useRouter();
  const isEdit = pathname.includes("/edit/");
  const playerInputRefs = useRef<Map<string, PlayerInputHandle>>(new Map());

  // Functions
  const handleAddPlayer = () => {
    setPlayers([...players, makeBlankPlayer()]);
  };

  // A player leaving a team keeps the team; the last one out removes the
  // team's card, which keeps the tie links around it consistent.
  const handleReducePlayer = (id: string) => {
    if (players.length <= 1) return;
    const cardIdx = cards.findIndex((c) => c.members.some((m) => m.id === id));
    if (cards[cardIdx].members.length > 1) {
      setPlayers(players.filter((player) => player.id !== id));
    } else {
      setCards(removeCard(cards, cardIdx));
    }
  };

  // Stepper "-" in regular mode drops the last player row.
  const handleReduceLastPlayer = () => {
    if (players.length > 1) {
      setPlayers(players.slice(0, -1));
    }
  };

  const handleUpdates = (id: string, updates: Partial<Player>) => {
    setPlayers((prev) =>
      prev.map((player) =>
        player.id === id ? { ...player, ...updates } : player,
      ),
    );
  };

  // Shared score/winner/tie controls write to every member of a team.
  const handleUpdateTeam = (teamId: string, updates: Partial<Player>) => {
    setPlayers((prev) =>
      prev.map((player) =>
        player.teamId === teamId ? { ...player, ...updates } : player,
      ),
    );
  };

  // Applies the same Object update to all players
  const handleUpdateAll = (updates: Partial<Player>) => {
    setPlayers((prev) => prev.map((player) => ({ ...player, ...updates })));
  };

  const handleAddMemberToTeam = (teamId: string) => {
    setPlayers((prev) => {
      const rep = prev.find((p) => p.teamId === teamId);
      const member = makeBlankPlayer(teamId);
      if (rep) {
        member.score = rep.score;
        member.tiedWithAbove = rep.tiedWithAbove;
      }
      let lastIdx = -1;
      prev.forEach((p, i) => {
        if (p.teamId === teamId) lastIdx = i;
      });
      const next = [...prev];
      next.splice(lastIdx + 1, 0, member);
      return next;
    });
  };

  const handleAddTeam = () => {
    setPlayers([...players, makeBlankPlayer(crypto.randomUUID())]);
  };

  // Group players into teams for team-mode rendering, preserving order.
  const teamOrder: string[] = [];
  const teamMap = new Map<string, Player[]>();
  for (const player of players) {
    const key = player.teamId ?? player.id;
    if (!teamMap.has(key)) {
      teamMap.set(key, []);
      teamOrder.push(key);
    }
    teamMap.get(key)!.push(player);
  }

  // Cards in finishing order: a team, or a single player outside team mode.
  // A card's tie link lives on all of its members.
  const cards = teamOrder.map((key) => ({
    key,
    members: teamMap.get(key)!,
    tiedWithAbove: teamMap.get(key)![0].tiedWithAbove,
  }));
  const setCards = (next: typeof cards) =>
    setPlayers(
      next.flatMap((card) =>
        card.members.map((m) => ({ ...m, tiedWithAbove: card.tiedWithAbove })),
      ),
    );
  const toggleTie = (idx: number) =>
    setCards(
      cards.map((c, i) =>
        i === idx ? { ...c, tiedWithAbove: !c.tiedWithAbove } : c,
      ),
    );

  // Live positions for the labels; the server derives the saved ones the same way
  const positionOf = new Map(
    computePositions(players).map((p) => [p.teamId ?? p.id, p.position]),
  );
  const showTies = !coop && !isSolo;
  const renderPosition = (cardKey: string, idx: number) => {
    const position = coop ? idx + 1 : positionOf.get(cardKey)!;
    return (
      <div
        className="pointer-events-none absolute left-2 top-1 z-0 flex select-none items-start gap-1 text-4xl leading-none text-muted-foreground/30"
        aria-hidden="true"
      >
        {position}
        {showTies && position === 1 && (
          <Crown className="mt-1 size-4 text-accent-1" />
        )}
      </div>
    );
  };

  const handleRemoveTeam = (teamId: string) => {
    if (cards.length <= 1) return;
    setCards(removeCard(cards, teamOrder.indexOf(teamId)));
  };

  // Drag and drop. Touch needs a long-press so a normal swipe still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 300, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const dragJoinsTie =
    drag !== null &&
    drag.from !== drag.over &&
    moveCard(cards, drag.from, drag.over)[drag.over].tiedWithAbove;
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDrag(null);
    if (!over) return;
    const from = teamOrder.indexOf(String(active.id));
    const to = teamOrder.indexOf(String(over.id));
    if (from !== to) setCards(moveCard(cards, from, to));
  };

  // Stepper "-" in team mode drops the last team (and all its members).
  const handleRemoveLastTeam = () => {
    if (teamOrder.length <= 1) return;
    const lastTeamId = teamOrder[teamOrder.length - 1];
    setPlayers((prev) => prev.filter((p) => p.teamId !== lastTeamId));
  };

  // Player-name combobox shared by both modes; filters out accounts already
  // picked in other rows so the same profile can't be selected twice.
  const renderPlayerNameInput = (player: Player) => {
    const selectedProfileIds = new Set(
      players
        .filter((p) => p.id !== player.id && p.profileId !== 0)
        .map((p) => p.profileId),
    );
    const availablePlayers = selectablePlayers.filter(
      (p) => !selectedProfileIds.has(p.profileId),
    );
    return (
      <PlayerInput
        ref={(handle) => {
          if (handle) playerInputRefs.current.set(player.id, handle);
          else playerInputRefs.current.delete(player.id);
        }} // Remove the selected user by clearing the input field
        selectablePlayers={availablePlayers}
        playerId={player.id}
        playerSelect={handleUpdates}
        playerDetails={player.profileId !== 0 ? player : undefined}
        allowAnonymous={!isEdit}
        invalid={submitted && player.firstName === ""}
      />
    );
  };

  // Anonymous player button: Converts whatever is entered in the input into
  // the anonymous user's name
  const AnonymousButton = ({ player }: { player: Player }) => (
    <button
      type="button"
      aria-label={
        player.isAnonymous ? "Anonymous player" : "Mark as anonymous player"
      }
      title={
        player.isAnonymous ? "Anonymous player" : "Mark as anonymous player"
      }
      aria-pressed={player.isAnonymous}
      onClick={() => playerInputRefs.current.get(player.id)?.markAnonymous()}
      className={cn(
        "absolute bottom-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full transition-colors",
        player.isAnonymous
          ? "text-accent-5"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <Ghost className="h-4 w-4" />
    </button>
  );

  return (
    <div>
      {/* Coop: Scores + Win/ Lost are shared across all players in the session */}
      {/* Coop Toggle Button */}
      {coop && (
        <div className="my-3 flex flex-row gap-6 rounded-md bg-muted/40 px-4 py-3 md:flex-col md:gap-3">
          <div className="order-1 flex flex-col md:flex-row md:items-center md:justify-between">
            <Label className="text-muted-foreground mb-2 md:mb-0">
              Did the group win?
            </Label>
            <div
              role="group"
              aria-label="Session outcome"
              className="inline-flex rounded-md border bg-background p-0.5"
            >
              <button
                type="button"
                aria-pressed={players[0]?.isWinner === true}
                onClick={() => handleUpdateAll({ isWinner: true })}
                className={cn(
                  "flex items-center gap-1.5 rounded-[0.3rem] px-3 py-1.5 text-sm font-semibold transition-colors",
                  players[0]?.isWinner === true
                    ? "bg-accent-1 text-[oklch(25.3%_0.0321_265.95)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Trophy className="h-4 w-4" />
                Won
              </button>
              <button
                type="button"
                aria-pressed={players[0]?.isWinner === false}
                onClick={() => handleUpdateAll({ isWinner: false })}
                className={cn(
                  "flex items-center gap-1.5 rounded-[0.3rem] px-3 py-1.5 text-sm font-semibold transition-colors",
                  players[0]?.isWinner === false
                    ? "bg-destructive text-white"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Skull className="h-4 w-4" />
                Lost
              </button>
            </div>
          </div>

          {/* Coop Score Field */}
          <div className="order-2 flex flex-col md:flex-row md:items-center md:justify-between">
            <Label className="text-muted-foreground mb-2 md:mb-0">Score</Label>
            <div className="flex h-9 items-center gap-1.5">
              <div className="w-20">
                <ScoreInput
                  key="coop-score"
                  playerId="coop"
                  updateScore={(_id, updates) => handleUpdateAll(updates)}
                  initialValue={players[0]?.score}
                />
              </div>
              <span className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                pts
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Control Section */}
      <div className="flex justify-between items-center">
        {teamMode ? (
          <CountStepper
            count={teamOrder.length}
            onAdd={handleAddTeam}
            onRemove={handleRemoveLastTeam}
            addLabel="Add Team"
            removeLabel="Remove Team"
          />
        ) : (
          <CountStepper
            count={players.length}
            onAdd={handleAddPlayer}
            onRemove={handleReduceLastPlayer}
            addLabel="Add Player"
            removeLabel="Remove Player"
          />
        )}
        <div className="flex items-center gap-2">
          {isEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="font-semibold hover:cursor-pointer text-destructive border-destructive hover:bg-red-200 hover:text-red-600"
              onClick={() => router.back()}
              disabled={pending}
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="font-semibold text-white bg-accent-5 hover:bg-accent-5/80 focus-visible:ring-accent-5/20bg-accent-5 dark:bg-accent-5 dark:hover:bg-accent-5/80 hover:cursor-pointer"
            disabled={pending}
          >
            {pending ? (
              <div className="flex items-center">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                <span>{isEdit ? "Updating..." : "Saving..."}</span>
              </div>
            ) : isEdit ? (
              "Update"
            ) : (
              "Save"
            )}
          </Button>
        </div>
      </div>

      {/* Cards in finishing order: drag to reorder, link neighbours that tied */}
      <DndContext
        id="session-cards"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => {
          navigator.vibrate?.(10);
          const from = teamOrder.indexOf(String(active.id));
          setDrag({ from, over: from });
        }}
        onDragOver={({ over }) =>
          over &&
          setDrag(
            (d) => d && { ...d, over: teamOrder.indexOf(String(over.id)) },
          )
        }
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDrag(null)}
      >
        <SortableContext
          items={teamOrder}
          strategy={verticalListSortingStrategy}
        >
          {/* Team Mode: All members of the team share the same score and outcome */}
          {teamMode ? (
            <div className="flex flex-col mt-3">
              {cards.map(({ key: teamId, members, tiedWithAbove }, teamIdx) => {
                const teamRep = members[0];
                return (
                  <Fragment key={teamId}>
                    {showTies && teamIdx > 0 && (
                      <TieLink
                        tied={tiedWithAbove}
                        hidden={drag !== null}
                        onToggle={() => toggleTie(teamIdx)}
                      />
                    )}
                    {teamIdx > 0 && !showTies && <div className="h-3" />}
                    <SortableCard id={teamId} highlight={dragJoinsTie}>
                      {(handle) => (
                        <Card className="group relative w-full overflow-hidden border-muted-foreground/20 bg-card/50 backdrop-blur-sm transition-all hover:border-muted-foreground/50 rounded-md shadow-none">
                          {/* Team Position */}
                          {renderPosition(teamId, teamIdx)}
                          {handle}

                          {/* Remove Team */}
                          <Button
                            variant="ghost"
                            type="button"
                            size="icon"
                            className="absolute right-2 top-1 z-20 h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => handleRemoveTeam(teamId)}
                            disabled={teamOrder.length <= 1}
                          >
                            <X className="h-4 w-4" />
                            <span className="sr-only">Remove team</span>
                          </Button>

                          <CardContent className="relative z-10 py-3 px-6 sm:px-10">
                            <div className="flex flex-col gap-5 md:flex-row md:gap-6">
                              {/* Roster: label + member rows + add player */}
                              <div className="w-full min-w-0 md:flex-1">
                                <Label className="text-muted-foreground mb-2">
                                  Players
                                </Label>
                                <div className="flex flex-col gap-2">
                                  {members.map((player) => (
                                    <div
                                      key={player.id}
                                      className="flex items-center gap-1.5"
                                    >
                                      <div className="min-w-0 flex-1">
                                        {renderPlayerNameInput(player)}
                                      </div>
                                      <Button
                                        variant="ghost"
                                        type="button"
                                        size="icon"
                                        className="h-8 w-8 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                        onClick={() =>
                                          handleReducePlayer(player.id)
                                        }
                                        disabled={players.length <= 1}
                                      >
                                        <X className="h-4 w-4" />
                                        <span className="sr-only">
                                          Remove player
                                        </span>
                                      </Button>
                                    </div>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAddMemberToTeam(teamId)
                                    }
                                    className="mt-0.5 inline-flex w-fit items-center gap-1 text-sm font-semibold text-primary transition-colors hover:text-primary/80"
                                  >
                                    <Plus className="h-4 w-4" />
                                    Add player
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-4 border-t pt-4 md:border-t-0 md:pt-0 md:items-end md:justify-start md:shrink-0 md:self-start md:pr-2">
                                <div>
                                  <Label className="text-muted-foreground mb-2">
                                    Score
                                  </Label>
                                  <div className="flex h-9 items-center gap-1.5">
                                    <div className="w-20">
                                      <ScoreInput
                                        key={`${teamId}-score`}
                                        playerId={teamId}
                                        updateScore={(_id, updates) =>
                                          handleUpdateTeam(teamId, updates)
                                        }
                                        initialValue={teamRep.score}
                                      />
                                    </div>
                                    <span className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                                      pts
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                    </SortableCard>
                  </Fragment>
                );
              })}
            </div>
          ) : (
            <div className={cn("flex flex-col", coop ? "mt-2" : "mt-3")}>
              {cards.map(({ key, members, tiedWithAbove }, idx) => {
                const player = members[0];
                return (
                  <Fragment key={key}>
                    {showTies && idx > 0 && (
                      <TieLink
                        tied={tiedWithAbove}
                        hidden={drag !== null}
                        onToggle={() => toggleTie(idx)}
                      />
                    )}
                    {idx > 0 && !showTies && <div className="h-2" />}
                    <SortableCard id={key} highlight={dragJoinsTie}>
                      {(handle) => (
                        <Card className="group relative w-full overflow-hidden border-muted-foreground/20 bg-card/50 backdrop-blur-sm transition-all hover:border-muted-foreground/50 rounded-md shadow-none">
                          {/* Player Position */}
                          {renderPosition(key, idx)}
                          {handle}

                          {/* Remove Player */}
                          <Button
                            variant="ghost"
                            type="button"
                            size="icon"
                            className="absolute right-2 top-1 z-20 h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => handleReducePlayer(player.id)}
                          >
                            <X className="h-4 w-4" />
                          </Button>

                          {!isEdit && <AnonymousButton player={player} />}

                          {/* Card Body */}
                          <CardContent className="relative z-10 py-0 px-6 pb-4 sm:px-10 md:pb-0">
                            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
                              <div className="w-full md:max-w-lg md:flex-1 md:pr-0">
                                <Label className="text-muted-foreground mb-2">
                                  Player Name
                                </Label>
                                {renderPlayerNameInput(player)}
                              </div>

                              {/* Regular score input (not Coop) */}
                              {!coop && (
                                <div className="flex items-center gap-6 border-t pt-4 sm:gap-8 md:mr-4 md:border-t-0 md:pt-0">
                                  <div className="md:-left-1">
                                    <Label className="text-muted-foreground mb-2">
                                      Score
                                    </Label>
                                    <div className="flex items-center gap-1.5">
                                      <div className="w-20">
                                        <ScoreInput
                                          playerId={player.id}
                                          updateScore={handleUpdates}
                                          initialValue={player.score}
                                        />
                                      </div>
                                      <span className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                                        pts
                                      </span>
                                    </div>
                                  </div>

                                  {/* Solo games only have a single result score field */}
                                  {isSolo && (
                                    <div className="ml-auto md:ml-0">
                                      <Label className="text-muted-foreground mb-2 block">
                                        Result
                                      </Label>
                                      <div
                                        role="group"
                                        aria-label="Session outcome"
                                        className="inline-flex rounded-md border p-0.5"
                                      >
                                        <button
                                          type="button"
                                          aria-pressed={
                                            player.isWinner === true
                                          }
                                          onClick={() =>
                                            handleUpdates(player.id, {
                                              isWinner: true,
                                            })
                                          }
                                          className={cn(
                                            "flex items-center gap-1.5 rounded-[0.3rem] px-3 py-1.5 text-sm font-semibold transition-colors",
                                            player.isWinner === true
                                              ? "bg-accent-1 text-[oklch(25.3%_0.0321_265.95)]"
                                              : "text-muted-foreground hover:text-foreground",
                                          )}
                                        >
                                          <Trophy className="h-4 w-4" />
                                          Won
                                        </button>
                                        <button
                                          type="button"
                                          aria-pressed={
                                            player.isWinner === false
                                          }
                                          onClick={() =>
                                            handleUpdates(player.id, {
                                              isWinner: false,
                                            })
                                          }
                                          className={cn(
                                            "flex items-center gap-1.5 rounded-[0.3rem] px-3 py-1.5 text-sm font-semibold transition-colors",
                                            player.isWinner === false
                                              ? "bg-destructive text-white"
                                              : "text-muted-foreground hover:text-foreground",
                                          )}
                                        >
                                          <Skull className="h-4 w-4" />
                                          Lost
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      )}
                    </SortableCard>
                  </Fragment>
                );
              })}
            </div>
          )}
        </SortableContext>
      </DndContext>

      {/* Add a new team/ playere button */}
      <div className="flex w-full items-center justify-center mt-4">
        <Button
          variant="ghost"
          type="button"
          size="icon"
          className="rounded-full bg-primary/80 hover:bg-primary dark:hover:bg-primary"
          onClick={teamMode ? handleAddTeam : handleAddPlayer}
        >
          <Plus className="w-6 h-6 text-white" />
          <span className="sr-only">
            {teamMode ? "Add Team" : "Add Player"}
          </span>
        </Button>
      </div>
    </div>
  );
};

export default PlayerSessionSelection;
