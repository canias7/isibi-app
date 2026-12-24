/* A SCREEN'S "NO" DOES NOT END A PROGRAM (2026-12-24). The programs on Gloopy's screen are untrusted clients of X
 * (container/gloopy-screen.mjs), so X answers "BadAccess" to what they may not do. The everyday toolkits end the whole program on
 * any error they did not expect: the text editor closed, unsaved, because it tried to beep. This, loaded into those programs
 * only, passes over that one answer and leaves every other error to the program. It gives nothing: X has already refused. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stddef.h>
typedef struct { int type; void *display; unsigned long resourceid, serial; unsigned char error_code, request_code, minor_code; } Err;
typedef int (*Handler)(void *, Err *);
typedef Handler (*Setter)(Handler);
#define BAD_ACCESS 10
static Handler theirs;
static Setter real(void) {
  static Setter f;
  if (!f) f = (Setter)dlsym(RTLD_NEXT, "XSetErrorHandler");
  if (!f) { void *x = dlopen("libX11.so.6", RTLD_LAZY | RTLD_NOLOAD); if (x) f = (Setter)dlsym(x, "XSetErrorHandler"); }
  return f;
}
static int ours(void *d, Err *e) { return e->error_code == BAD_ACCESS || !theirs ? 0 : theirs(d, e); }
Handler XSetErrorHandler(Handler h) {
  Setter set = real();
  if (!set) return NULL;
  Handler was = set(ours), before = was == ours ? theirs : was;
  if (!h) { set(NULL); h = set(ours); } /* (NULL asks for X's own handler.) */
  theirs = h;
  return before;
}
__attribute__((constructor)) static void start(void) { Setter set = real(); if (set) { Handler was = set(ours); if (was != ours) theirs = was; } }
