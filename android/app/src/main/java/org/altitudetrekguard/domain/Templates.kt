package org.altitudetrekguard.domain

// Fixed texts (same as web/src/domain/templates.ts): used when Nano is missing/slow; the decision is already made by code.
object Templates {
    private val T = mapOf(
        "en" to mapOf(
            "ok" to ("OK to continue" to "No altitude sickness by the score. Drink, eat, go slow, and check again this evening or tomorrow morning."),
            "no_higher" to ("Don't go higher. Rest." to "This is altitude sickness. Stay at this altitude or lower, rest, drink, and check again in 4 hours. If it gets worse, go down."),
            "go_down" to ("Go down now" to "This is a danger sign. Go down now, even at night if it is safe to walk. Do not go alone. Even 300 to 1,000 m lower helps a lot."),
        ),
        "es" to mapOf(
            "ok" to ("Puedes continuar" to "Sin mal de altura según la puntuación. Bebe, come, ve despacio y revisa otra vez esta tarde o mañana temprano."),
            "no_higher" to ("No subas más. Descansa." to "Es mal de altura. Quédate a esta altura o más abajo, descansa, bebe y revisa otra vez en 4 horas. Si empeora, baja."),
            "go_down" to ("Baja ahora" to "Es una señal de peligro. Baja ahora, incluso de noche si es seguro caminar. No vayas solo. Bajar 300 a 1.000 m ayuda mucho."),
        ),
    )
    fun get(verdict: String, lang: String) = T.getValue(if (lang == "es") "es" else "en").getValue(verdict)
    fun followup(lang: String) = "headache" to (if (lang == "es") "¿Cómo está tu dolor de cabeza ahora?" else "How is your headache right now?")
    val LEVELS = mapOf("en" to listOf("None", "Mild", "Moderate", "Severe"), "es" to listOf("Nada", "Leve", "Moderado", "Fuerte"))
    val FORM = mapOf(
        "en" to listOf("headache" to "Headache", "gi" to "Nausea / no appetite / vomiting", "fatigue" to "Tired / weak", "dizziness" to "Dizzy / light-headed"),
        "es" to listOf("headache" to "Dolor de cabeza", "gi" to "Náuseas / sin apetito / vómitos", "fatigue" to "Cansancio / debilidad", "dizziness" to "Mareo"),
    )
    val FLAG_LABEL = mapOf(
        "confusion" to "Confused or acting strangely", "ataxia" to "Can't walk heel-to-toe in a straight line", "drowsy" to "Very drowsy, hard to wake",
        "breathless_rest" to "Breathless while resting", "cough_froth" to "Frothy or pink cough", "blue_lips" to "Blue lips or fingertips",
        "worse_after_rest" to "Worse despite rest", "fast_breathing" to "Very fast breathing at rest",
    )
    val VERDICT_WORD = mapOf("ok" to "OK", "no_higher" to "Don't go higher", "go_down" to "Go down")
}
