package vault

import (
	"strings"
	"unicode"
)

// StripEmojis removes emoji, pictograph, variation selector, and ZWJ runes so UI text stays clean.
func StripEmojis(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if isEmojiRune(r) {
			continue
		}
		b.WriteRune(r)
	}
	return strings.TrimSpace(strings.Join(strings.Fields(b.String()), " "))
}

func isEmojiRune(r rune) bool {
	switch {
	case r == 0x200D || r == 0xFE0F || r == 0xFE0E || r == 0x20E3:
		return true
	case r >= 0x1F000 && r <= 0x1FAFF:
		return true
	case r >= 0x2600 && r <= 0x27BF:
		return true
	case r >= 0x2300 && r <= 0x23FF:
		return true
	case r >= 0x2B00 && r <= 0x2BFF:
		return true
	case r >= 0xE000 && r <= 0xF8FF: // Private Use / Nerd Font glyphs
		return true
	case unicode.Is(unicode.So, r) && r > 0x00FF:
		return true
	}
	return false
}
