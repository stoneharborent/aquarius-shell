// The question before anything risky: gjs -m ask.js QUESTION [MORE]
// Ends with 0 for yes. Everything else is a no: the No button, Escape, a
// question that could not be shown.
//
// It is GNOME's own system question, the one that also asks for passwords: it
// lies over everything, takes the keyboard, and no app can answer it.
import Gcr from "gi://Gcr?version=4";
import System from "system";

const [question, more = ""] = ARGV;
let yes = false;
try {
    const prompt = Gcr.SystemPrompt.open(5, null);
    prompt.set_title("Miracle");
    prompt.set_message(question);
    prompt.set_description(more);
    prompt.set_continue_label("Yes");
    prompt.set_cancel_label("No");
    yes = prompt.confirm(null) === Gcr.PromptReply.CONTINUE;
    prompt.close(null);
} catch (e) {
    printerr(`miracle: the question could not be shown: ${e.message}`);
}
System.exit(yes ? 0 : 1);
