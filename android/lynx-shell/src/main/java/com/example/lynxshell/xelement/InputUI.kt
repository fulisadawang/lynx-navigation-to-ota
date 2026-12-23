package com.example.lynxshell.xelement

import android.content.Context
import android.os.Build
import android.text.InputType
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.xelement.LynxUIInputShadowNodeAutoRegistry
import com.lynx.xelement.input.LynxUIInput

/**
 * Enhanced `<input>` element extending XElement's [LynxUIInput] with:
 *
 * - Restoring `TYPE_CLASS_TEXT` when XElement sets a bare text variation
 *   (e.g. `type="password"` or `type="email"`) so autofill and password
 *   managers recognize the field properly.
 * - `android-incognito` -> `EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING`.
 * - `autocomplete` -> Android autofill hints (`setAutofillHints` + importance).
 * - `autocapitalize` -> `TYPE_TEXT_FLAG_CAP_SENTENCES` / `_WORDS` / `_CHARACTERS`.
 */
class InputUI(context: LynxContext) : LynxUIInput(context) {
    private var incognito = false
    private var capitalization = 0

    @LynxProp(name = "android-incognito", defaultBoolean = false)
    fun setIncognito(value: Boolean) {
        incognito = value
    }

    @LynxProp(name = "autocapitalize")
    fun setAutocapitalize(value: String?) {
        capitalization = capitalization(value)
    }

    @LynxProp(name = "autocomplete")
    fun setAutocomplete(value: String?) {
        val view = mView ?: return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val wanted = autofill(value)
        view.setAutofillHints(*wanted.hints.toTypedArray())
        view.importantForAutofill = wanted.importance
    }

    override fun onPropsUpdated() {
        super.onPropsUpdated()
        val view = mView ?: return
        view.applyKeyboard(keyboardSettings(view.inputType, view.imeOptions, incognito, capitalization))
    }

    companion object {
        /** Replaces XElement's default `input` behavior while preserving its shadow node. */
        fun behavior(): Behavior = object : Behavior("input") {
            override fun createUI(context: LynxContext): LynxUI<*> = InputUI(context)
            override fun createShadowNode(): ShadowNode = LynxUIInputShadowNodeAutoRegistry()
        }
    }
}

/** Keyboard configuration applied to an [EditText]: `inputType` and `imeOptions`. */
internal data class KeyboardSettings(val inputType: Int, val imeOptions: Int)

/** Applies [wanted] settings to an [EditText] while preserving typeface, transformation, and selection. */
internal fun EditText.applyKeyboard(wanted: KeyboardSettings) {
    if (wanted == KeyboardSettings(inputType, imeOptions)) return
    if (wanted.inputType != inputType) {
        val font = typeface
        val transformation = transformationMethod
        val selection = selectionStart to selectionEnd
        inputType = wanted.inputType
        typeface = font
        transformationMethod = transformation
        if (selection.first >= 0 && selection.second <= length()) {
            setSelection(selection.first, selection.second)
        }
    }
    imeOptions = wanted.imeOptions
    if (isFocused) {
        val keyboard = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        keyboard?.restartInput(this)
    }
}

/** Computes corrected [KeyboardSettings] from XElement's `inputType`, `imeOptions`, incognito, and capitalization. */
internal fun keyboardSettings(
    inputType: Int,
    imeOptions: Int,
    incognito: Boolean,
    capitalization: Int = 0,
): KeyboardSettings {
    val classless = inputType and InputType.TYPE_MASK_CLASS == 0 &&
        inputType and InputType.TYPE_MASK_VARIATION != 0
    val classed = if (classless) inputType or InputType.TYPE_CLASS_TEXT else inputType
    val type = capitalized(classed, capitalization)
    val options = if (incognito) {
        imeOptions or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
    } else {
        imeOptions and EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING.inv()
    }
    return KeyboardSettings(type, options)
}

private const val CAP_FLAGS = InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or
    InputType.TYPE_TEXT_FLAG_CAP_WORDS or
    InputType.TYPE_TEXT_FLAG_CAP_SENTENCES

private val AS_TYPED = setOf(
    InputType.TYPE_TEXT_VARIATION_PASSWORD,
    InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
    InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
    InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,
    InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS,
    InputType.TYPE_TEXT_VARIATION_URI,
)

/** Maps HTML `autocapitalize` values to Android `InputType.TYPE_TEXT_FLAG_CAP_*` flags. */
internal fun capitalization(value: String?): Int = when (value?.lowercase()) {
    "sentences", "on" -> InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
    "words" -> InputType.TYPE_TEXT_FLAG_CAP_WORDS
    "characters" -> InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
    else -> 0
}

/** Applies capitalization [flag] to [inputType] only for eligible text variations. */
internal fun capitalized(inputType: Int, flag: Int): Int {
    if (inputType and InputType.TYPE_MASK_CLASS != InputType.TYPE_CLASS_TEXT) return inputType
    val uncapitalized = inputType and CAP_FLAGS.inv()
    if (inputType and InputType.TYPE_MASK_VARIATION in AS_TYPED) return uncapitalized
    return uncapitalized or flag
}

/** Resolved Android autofill hints and `importantForAutofill` mode. */
internal data class Autofill(val hints: List<String>, val importance: Int)

private val AUTOFILL_HINTS = mapOf(
    "username" to View.AUTOFILL_HINT_USERNAME,
    "email" to View.AUTOFILL_HINT_EMAIL_ADDRESS,
    "current-password" to View.AUTOFILL_HINT_PASSWORD,
    "new-password" to "newPassword",
    "one-time-code" to "smsOTPCode",
)

private val WHITESPACE = Regex("[\\t\\n\\f\\r ]+")

/** Extracts the effective field token from an HTML `autocomplete` token list. */
internal fun fieldName(tokens: String): String? {
    val list = tokens.lowercase().split(WHITESPACE).filter(String::isNotEmpty)
    val named = if (list.lastOrNull() == "webauthn") list.dropLast(1) else list
    return named.lastOrNull()
}

/** Resolves an HTML `autocomplete` attribute value into Android [Autofill] metadata. */
internal fun autofill(token: String?): Autofill {
    val name = token?.let(::fieldName)
    if (name == "off") return Autofill(emptyList(), View.IMPORTANT_FOR_AUTOFILL_NO)
    val hint = AUTOFILL_HINTS[name] ?: return Autofill(emptyList(), View.IMPORTANT_FOR_AUTOFILL_AUTO)
    return Autofill(listOf(hint), View.IMPORTANT_FOR_AUTOFILL_YES)
}
