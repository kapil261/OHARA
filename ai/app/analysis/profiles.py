"""What each game trains, and the reference pace used alongside the elder's own usual pace.

Reference paces are design targets for an older adult playing at a calm pace, NOT clinical norms.
The analysis always leads with the elder's own usual; the reference is a secondary hint only.
"""

from typing import Dict, TypedDict


class GameProfile(TypedDict):
    title: str
    ability: str
    trains: str
    reference_sec_per_answer: float
    focus_tip: str
    everyday_tip: str


class AbilityProfile(TypedDict):
    label: str
    what: str
    everyday: str


ABILITIES: Dict[str, AbilityProfile] = {
    "memory": {
        "label": "Short-term memory",
        "what": "Holding something in mind for a few seconds (where a card was, what was just said).",
        "everyday": "Remembering where the glasses were put down, or what someone said a minute ago.",
    },
    "recognition": {
        "label": "Face and name recognition",
        "what": "Knowing familiar faces and putting the right name to them.",
        "everyday": "Recognising visitors, relatives on video calls and neighbours.",
    },
    "routine": {
        "label": "Routine and sequencing",
        "what": "Putting the steps of a day or a task in the right order (planning).",
        "everyday": "Getting ready in the morning, cooking, taking medicine at the right step of the day.",
    },
    "attention": {
        "label": "Listening attention",
        "what": "Focusing on a sound and connecting it to a memory.",
        "everyday": "Following a conversation, noticing the doorbell or the pressure-cooker whistle.",
    },
}

GAMES: Dict[str, GameProfile] = {
    "memory-match": {
        "title": "Memory Match",
        "ability": "memory",
        "trains": "Short-term (working) memory",
        "reference_sec_per_answer": 6.0,
        "focus_tip": "Play short Memory Match rounds more often, starting with fewer pairs, and praise every pair found.",
        "everyday_tip": "Keep everyday things (glasses, keys, phone) in one fixed, labelled place.",
    },
    "who-is-this": {
        "title": "Who is this?",
        "ability": "recognition",
        "trains": "Recognising family faces and names",
        "reference_sec_per_answer": 5.0,
        "focus_tip": "Look through the family album together before playing, and add clear, recent photos of the people who visit most.",
        "everyday_tip": "When someone arrives or calls, say their name and relation first: \"It's Rina, your daughter\".",
    },
    "my-day": {
        "title": "My Day",
        "ability": "routine",
        "trains": "Routine and sequencing",
        "reference_sec_per_answer": 8.0,
        "focus_tip": "Talk through the morning steps aloud while doing them, then play My Day at an easier level.",
        "everyday_tip": "Put a simple picture chart of the daily routine near the bed or kitchen.",
    },
    "sounds-of-home": {
        "title": "Sounds of Home",
        "ability": "attention",
        "trains": "Listening attention and reminiscence",
        "reference_sec_per_answer": 7.0,
        "focus_tip": "Play Sounds of Home in a quiet room and chat about each sound (rain, temple bell, market) to bring back memories.",
        "everyday_tip": "Reduce background noise (TV, radio) when talking to them.",
    },
}

KIND_LABEL: Dict[str, str] = {
    "MEDICINE": "Medicines",
    "WATER": "Water",
    "MEAL": "Meals",
    "WALK": "Walks",
    "APPOINTMENT": "Appointments",
}


def game_title(game_id: str) -> str:
    return GAMES.get(game_id, {}).get("title", game_id)  # type: ignore[return-value]
