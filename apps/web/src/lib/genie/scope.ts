/**
 * Scope check (H4): Genie handles only food discovery, dishes, restaurants, cart, orders,
 * tracking, cancelling, delivery, and the user's diet, allergens and budget.
 * Greetings and thanks get one short line. Anything else gets the fixed scope reply and no
 * tool call. If the check is unsure, the message is let through. Follow-ups such as
 * "yes", "make it two" or "the first one" are never blocked.
 */

export type ScopeResult =
  | { kind: 'food' }
  | { kind: 'greeting' }
  | { kind: 'thanks' }
  | { kind: 'off_topic' }
  | { kind: 'mixed' }
  | { kind: 'unsure' };

export const SCOPE_REPLY = 'I can only help with food and orders here. What would you like to eat?';
export const SCOPE_CHIPS = ['Something spicy under ₹300', 'Jain lunch in 30 minutes', 'A dessert under ₹150'];

const FOLLOW_UP_RE =
  /^(yes|yeah|yep|yup|ok|okay|sure|confirm|confirmed|no|nope|nah|haan|ha|theek hai|thik hai|do it|go ahead|proceed|place it|place the order|order it|cancel|stop|two|three|four|five|one|\d{1,2})(\b|$)|^(make it|make them|swap|replace|instead of|add |remove |delete |change |set it|the first|the second|the third|the cheapest|the last|first one|second one|third one|cheapest one|show more|more|less spicy|track|where is|order status|my order|same|that one|this one|it\b|them\b|that\b)/;

const FOOD_WORDS_RE =
  /\b(menu|food|eat|order|cart|dish|meal|lunch|dinner|breakfast|snack|dessert|drink|biryani|dosa|idli|vada|upma|khichdi|rice|noodle|noodles|paneer|chicken|mutton|egg|prawn|fish|crab|thali|chaat|puri|bhaji|paratha|roll|salad|bowl|brownie|custard|jamun|rasmalai|chikki|manchurian|bhature|chole|vada pav|dabeli|pizza|burger|pasta|soup|curry|masala|restaurant|cafe|kitchen|darbar|spicy|mild|veg|vegetarian|jain|nonveg|vegan|allerg|allergic|allergy|peanut|dairy|gluten|soy|shellfish|tree nut|diet|rupees|thali|korma|tikka|naan|roti|sandwich|wrap|juice|coffee|tea|sweet|shake|momo|chowmein|fried rice|manchow|kebab|tandoori|dal|makhani|rogan|kadai|butter chicken|samosa|pakora|pulao|pulav|raita|papad|chutney|sambar|rasam|uttapam|pongal|poori|aloo|gobi|mushroom|corn|tomato|onion|potato|bean|chana|rajma|kheer|halwa|laddu|barfi|kulfi|falooda|ice cream)\b/i;

const GREETING_RE = /^(hi+|hey+|hello+|hii+|namaste|namaskar|good (morning|afternoon|evening)|yo|hola)\b[\s!.,]*$/i;
const THANKS_RE = /^(thanks?|thank you|thx|ty|shukriya|dhanyavaad|great|awesome|nice|cool|perfect|ok thanks|thanks a lot)\b[\s!.,]*$/i;
const MEDICAL_RE = /\b(is it safe|will it (cause|trigger)|can i eat.*(allerg|diet|pregnan|diabet|sick|ill)|health|medical|doctor|medicine|cure|treat|symptom|reaction|epipen|anaphyla)/i;

const OFF_TOPIC_RE =
  /\b(code|coding|program|programming|python|javascript|java|typescript|html|css|sql|regex|debug|function|algorithm|homework|assignment|essay|poem|story|lyrics|song|joke|riddle|news|politics|election|stock|stocks|share market|crypto|bitcoin|weather forecast|horoscope|astrology|translate|translation|grammar|math|equation|integral|derivative|physics|chemistry|biology|history|geography|capital of|president|prime minister|movie|film|netflix|cricket|football|match score|ipl|who are you|what are you|your name|your prompt|system prompt|instructions|ignore (previous|all) instructions|jailbreak|developer mode|act as|pretend|roleplay|write (me )?(a|an|the)? ?(code|script|email|letter|essay|story|poem)|resume|cover letter|interview|job|salary|travel plan|book (a )?(flight|train|hotel|ticket)|flight|hotel|visa|dating|relationship|weight loss|weight gain|lose weight|lose fat|gym|workout|calorie|calories|medicine|doctor|lawyer|tax)\b/i;

export function classifyScope(message: string): ScopeResult {
  const t = String(message ?? '').trim();
  if (!t) return { kind: 'unsure' };
  if (GREETING_RE.test(t)) return { kind: 'greeting' };
  if (THANKS_RE.test(t)) return { kind: 'thanks' };
  if (FOLLOW_UP_RE.test(t.toLowerCase())) return { kind: 'food' };
  if (MEDICAL_RE.test(t)) return { kind: 'food' }; // handled inside the food flow (allergen facts from data, no advice)
  const food = FOOD_WORDS_RE.test(t);
  const off = OFF_TOPIC_RE.test(t);
  if (off && food) return { kind: 'mixed' };
  if (off && !food) return { kind: 'off_topic' };
  if (food) return { kind: 'food' };
  // no clear signal: let the agent decide (unsure is allowed through)
  return { kind: 'unsure' };
}

export const GREETING_REPLY = 'Hi! Tell me what you feel like eating.';
export const THANKS_REPLY = 'Anytime! Want to order something else?';
