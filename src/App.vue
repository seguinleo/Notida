<template>
  <div :class="onLine ? 'd-none' : ''" id="offline" role="status">
    <p>You are offline</p>
  </div>
  <div v-if="!isLocked || isSharedView" id="bottom-bar">
    <button v-if="!isSharedView" type="button" id="sidebar-indicator" class="btn-small bg-default"
      aria-label="Open sidebar" @click="openSidebar()">
      <i-fa6-solid-bars aria-hidden="true" />
    </button>
    <div id="search-section" class="bg-default" role="search">
      <i-fa6-solid-magnifying-glass aria-hidden="true" />
      <input v-model="searchValue" type="search" id="search-input" ref="searchInput" maxlength="30"
        aria-keyshortcuts="control+k" aria-label="Search notes" @keydown.enter.exact.prevent="gotoMatch(1)"
        @keydown.shift.enter.prevent="gotoMatch(-1)">
      <div v-if="searchTotal > 0" class="search-nav">
        <span class="txt-small">{{ searchIndex + 1 }}/{{ searchTotal }}</span>
        <button type="button" aria-label="Previous match" @click="gotoMatch(-1)">
          <i-fa6-solid-chevron-up aria-hidden="true" />
        </button>
        <button type="button" aria-label="Next match" @click="gotoMatch(1)">
          <i-fa6-solid-chevron-down aria-hidden="true" />
        </button>
      </div>
      <template v-else>
        <kbd>CTRL</kbd><kbd>K</kbd>
      </template>
    </div>
    <button v-if="!isSharedView" type="button" id="btn-add-note" ref="btnAddNote" class="btn-small bg-default"
      aria-label="Add a note" @click="openAddNoteModal()">
      <i-fa6-solid-plus aria-hidden="true" />
    </button>
  </div>
  <div id="layout">
    <nav v-if="!isLocked && !isSharedView" ref="sidebar">
      <div class="nav-buttons">
        <button v-if="isAuthenticated && !isLocked" type="button" @click="showManageAccountModal = true">
          <i-fa6-solid-circle-user />
          <span>Manage account</span>
        </button>
        <button v-if="(!isAuthenticated && isAuthenticatedResponse) && !isLocked" type="button"
          @click="openLoginModal()">
          <i-fa6-solid-circle-user />
          <span>Log in</span>
        </button>
        <button type="button" @click="showColorPickerModal = true">
          <i-fa6-solid-palette />
          <span>Palette</span>
        </button>
        <button v-if="!isLocked" type="button" @click="showSettingsModal = true">
          <i-fa6-solid-gear />
          <span>Settings</span>
        </button>
      </div>
      <div class="row d-flex justify-content-between align-items-center">
        <p class="bold">
          Notes
          ({{ filteredNotes.length }})
        </p>
        <button v-if="!isLocked" type="button" class="btn-small bg-default" aria-label="Sort notes"
          @click="showSortNotesModal = true">
          <i-fa6-solid-arrow-up-wide-short />
        </button>
      </div>
      <div id="list-notes" ref="listNotes">
        <template v-for="(notes, group) in groupedNotes" :key="group">
          <div v-if="notes.length" class="row note-group">
            <div class="row">
              <p class="bold">
                {{ group }}
              </p>
            </div>
            <button v-for="note in notes" :key="note.id" type="button" class="bg-default"
              @click="toggleFullscreen(note.id, $event)">
              <span class="note-icons">
                <i-fa6-solid-thumbtack v-if="note.pinned" aria-hidden="true" />
                <i-fa6-solid-link v-if="note.link" aria-hidden="true" />
              </span>
              <span class="list-notes-note-content">
                <span class="list-notes-title">
                  {{ note.title }}
                </span>
                <span class="list-notes-info">
                  <span v-if="note.category" class="badge bg-default txt-small">
                    #{{ note.category }}
                  </span>
                  <span class="txt-small">
                    {{ formatDate(note.date) }}
                  </span>
                </span>
              </span>
            </button>
          </div>
        </template>
      </div>
    </nav>
    <div id="error-notification" role="alert" class="d-none"></div>
    <div id="success-notification" role="status" class="d-none"></div>
    <div v-show="showSortNotesModal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <div class="popup-header">
            <div class="close">
              <button type="button" aria-label="Close modal" class="bg-default" @click="showSortNotesModal = false">
                <i-fa6-solid-chevron-left />
              </button>
            </div>
          </div>
          <fieldset>
            <legend>Sort notes</legend>
            <label class="custom-check">
              <input type="radio" name="sort-notes" value="1" v-model="sortOption">
              <span class="bg-default">Modification date</span>
            </label>
            <label class="custom-check">
              <input type="radio" name="sort-notes" value="2" v-model="sortOption">
              <span class="bg-default">Modification date (Z-A)</span>
            </label>
            <label class="custom-check">
              <input type="radio" name="sort-notes" value="3" v-model="sortOption">
              <span class="bg-default">Title (A-Z)</span>
            </label>
            <label class="custom-check">
              <input type="radio" name="sort-notes" value="4" v-model="sortOption">
              <span class="bg-default">Title (Z-A)</span>
            </label>
          </fieldset>
        </div>
      </div>
    </div>
    <div v-show="showDeleteNoteModal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <div class="popup-header">
            <div class="close">
              <button type="button" aria-label="Close modal" class="bg-default" @click="showDeleteNoteModal = false">
                <i-fa6-solid-chevron-left />
              </button>
            </div>
          </div>
          <form @submit.prevent="isAuthenticated ? deleteCloudNote() : deleteLocalNote()">
            <div class="row txt-small">
              <span class="italic">Deletion is permanent!</span>
            </div>
            <div class="row">
              <button type="submit" class="btn-danger w-100">Delete note</button>
            </div>
          </form>
        </div>
      </div>
    </div>
    <div v-if="showAddNoteModal" id="add-note-modal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <form @submit.prevent="isAuthenticated ? addCloudNote() : addLocalNote()">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default" @click="showAddNoteModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
              <div class="done">
                <button type="submit" id="submit-note-btn" :disabled="isAddingCloudNote">
                  <i-fa6-solid-check />
                  Done
                </button>
              </div>
            </div>
            <input type="text" v-model="noteTitle" maxlength="30" aria-label="Title" id="note-title" placeholder="Title"
              required>
            <div class="editor-wrapper">
              <CodeJarEditor v-model="noteContent" :spellcheck="isSpellcheck" />
            </div>
            <div class="row d-flex justify-content-between">
              <div class="add-note-modal-control">
                <button type="button" class="btn-small bg-default" aria-label="Add a category"
                  @click="showCategoryModal = true">
                  <i-fa6-solid-tags aria-hidden="true" />
                </button>
                <button type="button" class="btn-small bg-default" aria-label="Add a reminder"
                  @click="showReminderModal = true">
                  <i-fa6-solid-bell aria-hidden="true" />
                </button>
              </div>
              <div class="add-note-modal-control">
                <span class="txt-small">
                  {{ noteContent.length || '0' }}/{{ maxNoteContentLength }}
                </span>
                <button type="button" @click="clearNoteContent()" aria-label="Clear all content"
                  class="btn-small bg-default">
                  <i-fa6-solid-broom />
                </button>
              </div>
            </div>
            <div class="row">
              <div id="colors-section">
                <button v-for="color in allColors" :key="color" type="button" class="btn-color"
                  :class="[color, { selected: selectedColor === color }]" :aria-label="color"
                  @click="selectColor(color)"></button>
              </div>
            </div>
            <div class="row d-flex align-items-center">
              <span>
                Hide content
              </span>
              <label class="switch">
                <input type="checkbox" v-model="hiddenNote" role="switch" aria-label="Hide content">
                <span class="toggle-thumb" aria-hidden="true">
                  <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="off">
                    <rect x="12" y="6" width="1" height="12" />
                  </svg>
                  <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="on">
                    <circle cx="12" cy="12" r="5" stroke-width="1" fill="none" />
                  </svg>
                </span>
              </label>
            </div>
          </form>
        </div>
      </div>
    </div>
    <div v-show="showCategoryModal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <div class="popup-header">
            <div class="close">
              <button type="button" aria-label="Close modal" class="bg-default" @click="showCategoryModal = false">
                <i-fa6-solid-chevron-left />
              </button>
            </div>
          </div>
          <div v-if="allCategories.size > 0" class="row">
            <fieldset>
              <legend>Select a category</legend>
              <label v-for="category in allCategories" :key="category" class="custom-check">
                <input type="radio" name="add-cat" :value="category" v-model="selectedCategory"
                  @click="toggleCategory(category)">
                <span class="bg-default">{{ category }}</span>
              </label>
            </fieldset>
          </div>
          <div class="row">
            <form @submit.prevent="createCategory()">
              <div class="row">
                <input type="text" v-model="newCategory" placeholder="New category name" id="category-name"
                  maxlength="30" aria-label="New category name" required>
              </div>
              <div class="row txt-small">
                <span class="italic">Categories not linked to notes are removed!</span>
              </div>
              <button type="submit" class="w-100 bg-default">Create category</button>
            </form>
          </div>
        </div>
      </div>
    </div>
    <div v-show="showReminderModal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <div class="popup-header">
            <div class="close">
              <button type="button" aria-label="Close modal" class="bg-default" @click="showReminderModal = false">
                <i-fa6-solid-chevron-left />
              </button>
            </div>
          </div>
          <div class="row bold">
            Reminder date
          </div>
          <div class="row">
            <input type="datetime-local" v-model="reminderNote" aria-label="Date">
          </div>
        </div>
      </div>
    </div>
    <div v-show="showColorPickerModal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <div class="popup-header">
            <div class="close">
              <button type="button" aria-label="Close modal" class="bg-default" @click="showColorPickerModal = false">
                <i-fa6-solid-chevron-left />
              </button>
            </div>
            <div class="done">
              <button type="button" class="btn-danger" @click="resetTheme()">
                Reset
              </button>
            </div>
          </div>
          <div class="row bold">
            Change theme
          </div>
          <IroJs ref="IroJs" />
        </div>
      </div>
    </div>
    <div v-show="showSettingsModal" class="modal" role="dialog" aria-modal="true">
      <div class="popup">
        <div class="popup-content">
          <div class="popup-header">
            <div class="close">
              <button type="button" aria-label="Close modal" class="bg-default" @click="showSettingsModal = false">
                <i-fa6-solid-chevron-left />
              </button>
            </div>
          </div>
          <div class="row">
            <a href="https://leoseguin.fr/mentionslegales/" rel="noopener noreferrer">Legal notice / privacy</a>
          </div>
          <div class="row">
            <a href="https://github.com/seguinleo/Notida/wiki/Markdown" rel="noopener noreferrer">Markdown guide</a>
          </div>
          <div class="row">
            <a href="https://github.com/seguinleo/Notida/wiki/Shortcuts" rel="noopener noreferrer">Shortcuts</a>
          </div>
          <div class="row">
            <a href="https://github.com/seguinleo/Notida/discussions" rel="noopener noreferrer">Help and
              discussions</a>
          </div>
          <div class="row d-flex align-items-center justify-content-between">
            <span>
              Spellcheck
            </span>
            <label class="switch">
              <input v-model="isSpellcheck" type="checkbox" @change="toggleSpellcheck()" role="switch"
                aria-label="Spellcheck">
              <span class="toggle-thumb" aria-hidden="true">
                <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="off">
                  <rect x="12" y="6" width="1" height="12" />
                </svg>
                <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="on">
                  <circle cx="12" cy="12" r="5" stroke-width="1" fill="none" />
                </svg>
              </span>
            </label>
          </div>
          <div class="row d-flex align-items-center justify-content-between">
            <span>
              Lock app
            </span>
            <label class="switch">
              <input v-model="fingerprintEnabled" type="checkbox" @change="toggleLockApp()" role="switch"
                aria-label="Lock app">
              <span class="toggle-thumb" aria-hidden="true">
                <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="off">
                  <rect x="12" y="6" width="1" height="12" />
                </svg>
                <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="on">
                  <circle cx="12" cy="12" r="5" stroke-width="1" fill="none" />
                </svg>
              </span>
            </label>
          </div>
          <div class="row d-flex align-items-center justify-content-between">
            <button type="button" class="bg-default" @click="exportNotes('md')">Export all notes (.md)</button>
          </div>
          <div class="row">
            <p class="version">
              GPL-3.0 &copy;
              <a href="https://github.com/seguinleo/Notida/" rel="noopener noreferrer">v27.0.1</a>
            </p>
          </div>
        </div>
      </div>
    </div>
    <template v-if="(isAuthenticated && isAuthenticatedResponse) && !isLocked">
      <div v-show="showManageAccountModal" class="modal" role="dialog" aria-modal="true">
        <div class="popup">
          <div class="popup-content">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default"
                  @click="showManageAccountModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
            </div>
            <div class="row d-flex align-items-center justify-content-between">
              <span class="bold">{{ username }}</span>
              <span class="txt-small">
                Last login {{ lastLoginDate }}
              </span>
            </div>
            <div class="row">
              <button type="button" class="w-100 bg-default" @click="fetchLogout()">Log out</button>
            </div>
            <div class="row">
              <button type="button" class="w-100 bg-default" @click="fetchLogoutAll()">
                Log out from all devices
                ({{ allUserSessions }})
              </button>
            </div>
            <div class="row">
              <span class="txt-small">{{ allUserDecryptedNotes.length }} / {{ maxNotesPerUser }} notes</span>
              <progress :max="maxNotesPerUser" :value="allUserDecryptedNotes.length"></progress>
            </div>
            <div class="row bold">Two-factor authentication</div>
            <div v-if="!totpEnabled" class="row">
              <div v-if="!totpQr" class="row">
                <button type="button" class="w-100 bg-default" @click="startTotpSetup()">Enable 2FA</button>
              </div>
              <template v-if="totpQr">
                <div class="row">
                  <img :src="totpQr" alt="2FA QR code" width="180" height="180">
                  <p class="txt-small">{{ totpSecret }}</p>
                </div>
                <div class="row">
                  <form class="totp-confirm" @submit.prevent="enableTotp()">
                    <input id="totp-enable" type="text" inputmode="numeric" pattern="\d{6}" maxlength="6"
                      autocomplete="one-time-code" placeholder="2FA code" aria-label="2FA code" required>
                    <button type="submit" class="bg-default">Confirm</button>
                  </form>
                </div>
                <div class="row">
                  <span class="italic">If you lose your authenticator, you will permanently lose access to your
                    account and notes!</span>
                </div>
              </template>
            </div>
            <div v-else class="row">
              <form @submit.prevent="disableTotp()">
                <div class="row">
                  <input id="totp-disable-psswd" type="password" minlength="8" maxlength="64" placeholder="Password"
                    autocomplete="current-password" aria-label="Password" required>
                </div>
                <button type="submit" class="btn-danger w-100">Disable 2FA</button>
              </form>
            </div>
            <div class="row bold">
              Update password
            </div>
            <div class="row">
              <form @submit.prevent="updatePassword()">
                <div class="row">
                  <input id="old-psswd" type="password" minlength="8" maxlength="64" aria-label="Old password"
                    autocomplete="current-password" placeholder="Old password" required>
                </div>
                <div class="row">
                  <input id="new-psswd" type="password" minlength="8" maxlength="64" aria-label="New password"
                    autocomplete="new-password" placeholder="New password" required>
                </div>
                <div class="row">
                  <input id="new-psswd-valid" type="password" minlength="8" maxlength="64" autocomplete="new-password"
                    placeholder="Confirm new password" aria-label="Confirm new password" required>
                </div>
                <button type="submit" class="w-100 bg-default">Update password</button>
              </form>
            </div>
            <div class="row bold">
              Delete account
            </div>
            <div class="row">
              <form @submit.prevent="deleteAccount()">
                <div class="row">
                  <input id="delete-psswd" type="password" minlength="8" maxlength="64" placeholder="Password"
                    autocomplete="current-password" aria-label="Password" required>
                </div>
                <div class="row txt-small">
                  <span class="italic">Deletion is permanent and all notes will be deleted!</span>
                </div>
                <button type="submit" class="btn-danger w-100">Delete account</button>
              </form>
            </div>
          </div>
        </div>
      </div>
      <div v-show="showPrivateNoteModal" class="modal" role="dialog" aria-modal="true">
        <div class="popup">
          <div class="popup-content">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default" @click="showPrivateNoteModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
            </div>
            <form @submit.prevent="publicNote()">
              <div class="row d-flex align-items-center justify-content-between">
                <span>
                  One-time access
                </span>
                <label class="switch switch-danger">
                  <input v-model="oneTimeAccessNote" type="checkbox" role="switch" aria-label="One-time access">
                  <span class="toggle-thumb" aria-hidden="true">
                    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="off">
                      <rect x="12" y="6" width="1" height="12" />
                    </svg>
                    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" class="on">
                      <circle cx="12" cy="12" r="5" stroke-width="1" fill="none" />
                    </svg>
                  </span>
                </label>
              </div>
              <div class="row">
                <input type="password" v-model="sharePassword" minlength="8" maxlength="64" autocomplete="new-password"
                  placeholder="Password (optional)" aria-label="Password (optional)">
              </div>
              <div class="row txt-small">
                <span class="italic">Making your note public generates a random link to share it.</span>
              </div>
              <div class="row">
                <button type="submit" class="w-100 bg-default">Make public</button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div v-show="showPublicNoteModal" class="modal" role="dialog" aria-modal="true">
        <div class="popup">
          <div class="popup-content">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default" @click="showPublicNoteModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
            </div>
            <div class="row d-flex">
              <p id="public-note-link" class="bg-default txt-small">{{ noteLink }}</p>
              <button type="button" class="btn-small bg-default" aria-label="Copy link" @click="copySharedNoteLink()">
                <i-fa6-solid-clipboard />
              </button>
            </div>
            <div v-if="noteShareFragment.startsWith('p.')" class="row txt-small">
              <i-fa6-solid-lock aria-hidden="true" />
              <span class="italic">Password-protected link</span>
            </div>
            <form @submit.prevent="privateNote()">
              <div class="row txt-small">
                <span class="italic">Making your note private removes the link.</span>
              </div>
              <div class="row">
                <button type="submit" class="btn-danger w-100">Make private</button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div v-show="showNoteHistoricModal" id="note-historic-modal" class="modal" role="dialog" aria-modal="true">
        <div class="popup">
          <div class="popup-content">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default"
                  @click="showNoteHistoricModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
            </div>
            <div class="row bold">
              Last version
            </div>
            <div class="row">
              <p id="note-historic-content"></p>
            </div>
          </div>
        </div>
      </div>
    </template>
    <template v-else-if="isAuthenticatedResponse && !isLocked">
      <div v-show="showLoginModal" class="modal" role="dialog" aria-modal="true">
        <div class="popup">
          <div class="popup-content">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default" @click="showLoginModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
            </div>
            <form @submit.prevent="loginUser()">
              <div class="row">
                <input id="name-login" type="text" minlength="3" maxlength="30" placeholder="Username"
                  spellcheck="false" autocomplete="username" autocapitalize="none" autocorrect="off"
                  aria-label="Username" required>
              </div>
              <div class="row">
                <input id="psswd-login" type="password" minlength="8" maxlength="64" placeholder="Password"
                  autocomplete="current-password" aria-label="Password" required>
              </div>
              <div v-if="totpRequired" class="row">
                <input id="totp-login" type="text" inputmode="numeric" pattern="\d{6}" maxlength="6"
                  autocomplete="one-time-code" placeholder="2FA code" aria-label="2FA code">
              </div>
              <div class="row">
                <button type="submit" class="w-100 bg-default" :disabled="isLoginLoading">Log in</button>
              </div>
              <div class="row align-center">
                <button type="button" class="w-100 bg-default" @click="openCreateAccountModal()">Don't have an
                  account yet?</button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <div v-show="showCreateAccountModal" class="modal" role="dialog" aria-modal="true">
        <div class="popup">
          <div class="popup-content">
            <div class="popup-header">
              <div class="close">
                <button type="button" aria-label="Close modal" class="bg-default"
                  @click="showCreateAccountModal = false">
                  <i-fa6-solid-chevron-left />
                </button>
              </div>
            </div>
            <form @submit.prevent="createAccount()">
              <div class="row">
                <input id="name-create" type="text" minlength="3" maxlength="30" spellcheck="false"
                  autocomplete="username" autocapitalize="none" autocorrect="off" placeholder="Username"
                  aria-label="Username" required>
              </div>
              <div class="row">
                <input id="psswd-create" type="password" minlength="8" maxlength="64" placeholder="Password"
                  autocomplete="new-password" aria-label="Password" required>
              </div>
              <div class="row">
                <input id="psswd-create-valid" type="password" minlength="8" maxlength="64" autocomplete="new-password"
                  placeholder="Confirm password" aria-label="Confirm password" required>
              </div>
              <div class="row">
                <span class="italic">Your password is stored securely and your notes are encrypted. You will not be
                  able to recover your password if you forget it. Save your local notes before log in!</span>
              </div>
              <div class="row">
                <button type="submit" class="w-100 bg-default">Create my account</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </template>
    <main :class="noteLinkInUrl ? 'shared-main' : ''">
      <template v-if="noteLinkInUrl">
        <div v-if="!sharedNoteRevealed" class="shared-note">
          <div class="shared-note-menu align-center">
            <div v-if="sharedNeedsPassword" class="row">
              <input type="password" v-model="sharedPassword" maxlength="64" placeholder="Password" autocomplete="off"
                aria-label="Password" @keyup.enter="revealSharedNote($event)">
            </div>
            <button type="button" class="w-100 bg-default" :disabled="sharedNoteLoading"
              @click="revealSharedNote($event)">
              Show note
            </button>
          </div>
        </div>
        <div v-else-if="sharedNote !== null" class="shared-note">
          <div class="note-container">
            <div v-if="sharedNote.oneTimeAccess" class="row align-center italic">
              The note will be deleted after you read it!
            </div>
            <h2 class="title">
              {{ sharedNote.title }}
            </h2>
            <div v-if="sharedNote.reminder" class="row align-center">
              <span class="reminder-date bg-default txt-small">
                <i-fa6-solid-bell />
                {{ formatDate(sharedNote.reminder) }}
              </span>
            </div>
            <div v-html="sharedNote.contentHtml" class="note-content"></div>
          </div>
          <div v-if="sharedNote.date" class="align-center txt-small">
            {{ formatDate(sharedNote.date) }}
          </div>
        </div>
      </template>
      <template v-else>
        <button v-if="isLocked" id="btn-unlock-float" type="button" class="bg-default" aria-label="Unlock app"
          @click="unlockApp()">
          <i-fa6-solid-lock />
        </button>
        <template v-else>
          <div v-if="!isAuthenticated && allUserDecryptedNotes.length === 0 && !getNotesResponse" class="welcome">
            <p class="align-center">
              <img alt="" src="/pwa/apple-touch-icon.png" width="52" height="52">
            </p>
            <h1 class="align-center">
              Welcome to <span class="txt-primary">Notida.</span>
            </h1>
            <p class="align-center italic">
              A fast, private and secure web notebook.
            </p>
            <p class="align-center">
              <img alt="License GPL-3" width="102" height="20" src="./assets/img/license-GPL-3.svg">
            </p>
            <h2>⭐Features</h2>
            <p><strong>Rich note editor</strong>: Create notes using Markdown, HTML and math. Organize your content with task lists, reminders, tables or code blocks.</p>
            <p><strong>Multimedia support</strong>: Embed images, audio files and videos directly into your notes using URLs.</p>
            <p><strong>Custom categories</strong>: Create your own categories to organize and easily find your notes.
            </p>
            <p><strong>Cross-device sync</strong>: Access your notes across all your devices by signing in with a username and password. No email address required.</p>
            <p><strong>Public sharing</strong>: Share individual notes with anyone through randomly generated URLs.</p>
            <h2>🔒Security</h2>
            <p>Privacy and security are fundamental principles of Notida. The application incorporates multiple security mechanisms and follows the recommendations of OWASP.</p>
            <p><strong>E2EE</strong>: Notes are end-to-end encrypted using a DEK derived from your password and via <code>XChaCha20-Poly1305</code>. The server never sees your password or your notes. If you forget your password, your notes cannot be recovered.
            </p>
            <p><strong>Biometric app locking</strong>: Lock the application using your device's biometric authentication (fingerprint, face recognition, etc.). Biometric data remains local; it never leaves your device.</p>
            <p><strong>GDPR</strong>: Accounts are automatically deleted after one year of inactivity after the last login.</p>
            <h2>🌐Community</h2>
            <p>If you find issues, vulnerabilities or if you have any suggestions, feel free to <a href="https://github.com/seguinleo/Notida/" rel="noopener noreferrer">discuss</a>!</p>
          </div>
          <div v-for="note in filteredNotes" :key="note.id" class="note"
            :class="[note.color, { 'hidden-note': note.hidden }, { 'fullscreen-note': fullscreenNoteId === note.id }]"
            role="article" tabindex="0" :aria-labelledby="`note-title-${note.id}`"
            :aria-expanded="fullscreenNoteId === note.id" @click="toggleFullscreen(note.id, $event)"
            @keydown.enter.self="toggleFullscreen(note.id, $event)"
            @keydown.space.self.prevent="toggleFullscreen(note.id, $event)"
            @keydown.esc="fullscreenNoteId === note.id && toggleFullscreen(note.id, $event)">
            <div class="note-container">
              <div class="title">
                <h2 :id="`note-title-${note.id}`">{{ note.title }}</h2>
                <span v-if="note.category" class="badge bg-default">
                  #{{ note.category }}
                </span>
              </div>
              <div v-if="note.reminder" class="row align-center">
                <span class="reminder-date bg-default txt-small">
                  <i-fa6-solid-bell aria-hidden="true" />
                  {{ formatDate(note.reminder) }}
                </span>
              </div>
              <div v-if="note.hidden" class="note-content">Hidden note</div>
              <div v-else v-html="note.contentHtml" class="note-content"></div>
            </div>
            <div class="bottom-note-actions">
              <button type="button" aria-label="Edit note" @click="noteActions(note, 'edit-note')">
                <i-fa6-solid-pen aria-hidden="true" />
              </button>
              <button v-if="note.pinned" type="button" aria-label="Unpin note" @click="noteActions(note, 'pin-note')">
                <i-fa6-solid-thumbtack-slash aria-hidden="true" />
              </button>
              <button v-else type="button" aria-label="Pin note" @click="noteActions(note, 'pin-note')">
                <i-fa6-solid-thumbtack aria-hidden="true" />
              </button>
              <button v-if="note.content && !note.hidden" type="button" aria-label="Copy note"
                @click="noteActions(note, 'copy-note')">
                <i-fa6-solid-clipboard aria-hidden="true" />
              </button>
              <button v-if="!note.link" type="button" aria-label="Delete note"
                @click="noteActions(note, 'delete-note')">
                <i-fa6-solid-trash-can aria-hidden="true" />
              </button>
              <button v-if="isAuthenticated && note.content" type="button" aria-label="Share note"
                @click="noteActions(note, 'share-note')">
                <i-fa6-solid-link aria-hidden="true" />
              </button>
              <button v-if="isAuthenticated && note.historic" type="button" aria-label="Show note historic"
                @click="noteActions(note, 'historic-note')">
                <i-fa6-solid-clock-rotate-left aria-hidden="true" />
              </button>
            </div>
          </div>
        </template>
      </template>
    </main>
  </div>
</template>

<script>
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import IroJs from './components/IroJs.vue'
import CodeJarEditor from './components/CodeJarEditor.vue'
import { gfmHeadingId } from 'marked-gfm-heading-id'
import { diffWords } from 'diff'
import Mark from 'mark.js'
import mathMarked from '@webc.site/math-marked'
import {
  deriveKeys, createAccountKeys, unlockDek, rewrapDek, clearDek, hasDek,
  cloudNotes, localNotes, newShare, recoverShareFragment, reshare, decryptShared
} from './utils/e2ee.js'

const MARKED_CONFIG = {
  breaks: true
}

const PURIFY_CONFIG = {
  SANITIZE_NAMED_PROPS: true,
  USE_PROFILES: { html: true, mathMl: true },
  FORBID_TAGS: ['button', 'dialog', 'div', 'footer', 'form', 'header', 'iframe', 'label', 'main', 'nav', 'option', 'select', 'script', 'style', 'textarea'],
  FORBID_ATTR: ['data', 'onerror', 'onclick', 'style'],
  ADD_TAGS: ['annotation', 'semantics']
}

const DATE_OPTIONS = {
  weekday: 'short',
  year: '2-digit',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
}

const ALLOWED_CLASSES = new Set([
  'txt-red', 'txt-green', 'txt-dark-blue', 'txt-blue',
  'txt-cyan', 'txt-pink', 'txt-yellow', 'txt-brown',
  'bold', 'italic', 'underline', 'strikethrough', 'txt-small',
  'align-left', 'align-center', 'align-right', 'align-justify',
  'float-left', 'float-right'
])

const ALLOWED_CLASS_PATTERNS = /^(katex|katex-[a-z-]+|math|language-[\w-]+)$/

const isAllowedClass = (c) => ALLOWED_CLASSES.has(c) || ALLOWED_CLASS_PATTERNS.test(c)

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.hasAttribute?.('class')) {
    const kept = [...node.classList].filter(isAllowedClass)
    if (kept.length) node.setAttribute('class', kept.join(' '))
    else node.removeAttribute('class')
  }
  if (node.tagName === 'A' && node.hasAttribute('href')) {
    node.setAttribute('rel', 'noopener noreferrer nofollow')
  }
  if (node.tagName === 'IMG') {
    node.setAttribute('referrerpolicy', 'no-referrer')
    node.setAttribute('loading', 'lazy')
  }
})

marked.use(MARKED_CONFIG, mathMarked(), gfmHeadingId())

const lockApp = localStorage.getItem('lock-app') === 'true'

const SEARCH_TARGETS = '.note .title, .note .note-content, .shared-note .title, .shared-note .note-content'
const SEARCH_MARKS = '.note mark, .shared-note mark'

export default {
  data() {
    return {
      username: '',
      touchstartX: 0,
      touchendX: 0,
      touchstartY: 0,
      touchendY: 0,
      timeoutNotification: null,
      fingerprintEnabled: lockApp,
      onLine: true,
      editorTextarea: null,
      isSpellcheck: localStorage.getItem('spellcheck') !== 'false',
      isLocked: lockApp,
      isLoginLoading: false,
      isAddingCloudNote: false,
      isAuthenticated: false,
      isAuthenticatedResponse: false,
      isNoteUpdate: false,
      getNotesResponse: true,
      maxNotesPerUser: 0,
      maxNoteContentLength: 50000,
      allUserRawLocalNotes: [],
      allUserDecryptedNotes: [],
      allUserSessions: 0,
      allCategories: new Set(),
      newCategory: '',
      allColors: [
        'bg-default', 'bg-red', 'bg-orange', 'bg-lime', 'bg-green',
        'bg-cyan', 'bg-blue', 'bg-purple', 'bg-pink'
      ],
      sortOption: localStorage.getItem('sort-notes') || '1',
      lastLoginDate: '',
      noteTitle: '',
      noteContent: '',
      currentNoteId: null,
      fullscreenNoteId: null,
      selectedCategory: '',
      selectedColor: 'bg-default',
      hiddenNote: false,
      reminderNote: null,
      oneTimeAccessNote: false,
      searchValue: '',
      searchIndex: 0,
      searchTotal: 0,
      wrappedDek: '',
      noteShareFragment: '',
      shareFragment: '',
      csrfToken: null,
      urlParams: '',
      noteLink: '',
      noteLinkInUrl: '',
      sharedNote: null,
      sharePassword: '',
      sharedNeedsPassword: false,
      sharedPassword: '',
      sharedNoteRevealed: false,
      sharedNoteLoading: false,
      showAddNoteModal: false,
      showSortNotesModal: false,
      showDeleteNoteModal: false,
      showCategoryModal: false,
      showReminderModal: false,
      showColorPickerModal: false,
      showSettingsModal: false,
      showManageAccountModal: false,
      showPrivateNoteModal: false,
      showPublicNoteModal: false,
      showNoteHistoricModal: false,
      showLoginModal: false,
      showCreateAccountModal: false,
      totpRequired: false,
      totpEnabled: false,
      totpQr: '',
      totpSecret: '',
    }
  },
  components: { IroJs, CodeJarEditor },
  watch: {
    searchValue() {
      clearTimeout(this._searchTimer)
      this._searchTimer = setTimeout(() => {
        this.highlightMatches()
      }, 100)
    },
    async sortOption() {
      if (!['1', '2', '3', '4'].includes(this.sortOption)) return
      if (this.sortOption === '1') localStorage.removeItem('sort-notes')
      else localStorage.setItem('sort-notes', this.sortOption)
      if (this.isAuthenticated) await this.getCloudNotes()
      else await this.getLocalNotes()
    },
  },
  computed: {
    groupedNotes() {
      const groups = {
        Today: [],
        Yesterday: [],
        'This month': [],
        'This year': [],
        Old: []
      }

      const now = new Date()
      const currentYear = now.getFullYear()
      const currentMonth = now.getMonth()

      const today = new Date(now)
      today.setHours(0, 0, 0, 0)

      const yesterday = new Date(today)
      yesterday.setDate(yesterday.getDate() - 1)

      const todayTime = today.getTime()
      const yesterdayTime = yesterday.getTime()

      for (const note of this.filteredNotes) {
        const date = new Date(note.date)
        const year = date.getFullYear()
        const month = date.getMonth()

        if (year === currentYear && month === currentMonth) {
          const dateTime = new Date(date)
          dateTime.setHours(0, 0, 0, 0)

          switch (dateTime.getTime()) {
            case todayTime:
              groups.Today.push(note)
              break

            case yesterdayTime:
              groups.Yesterday.push(note)
              break

            default:
              groups['This month'].push(note)
          }
        } else if (year === currentYear) {
          groups['This year'].push(note)
        } else {
          groups.Old.push(note)
        }
      }
      return groups
    },
    filteredNotes() {
      const search = this.normalize(this.searchValue)
      if (!search) return this.allUserDecryptedNotes

      return this.allUserDecryptedNotes.filter(note => {
        if (this.normalize(note.title).includes(search)) return true
        if (note.hidden) return false
        return this.normalize(note.content).includes(search)
      })
    },
    isSharedView() {
      return Boolean(this.noteLinkInUrl)
    }
  },
  async mounted() {
    this.urlParams = new URLSearchParams(window.location.search)
    const link = this.urlParams.get('link')
    if (link) {
      this.noteLinkInUrl = link
      this.shareFragment = window.location.hash.slice(1)
      if (!/^[a-f0-9]{16}$/i.test(link) ||
        !/^(?:[A-Za-z0-9_-]{43}|p\.[A-Za-z0-9_-]{22})$/.test(this.shareFragment)) {
        this.sharedNote = { title: 'Wrong public link' }
        this.sharedNoteRevealed = true
      } else {
        this.sharedNeedsPassword = this.shareFragment.startsWith('p.')
      }
      return
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js')
        .catch(err => console.warn('PWA registration failed:', err))
    }

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key.toUpperCase() === 'K') {
        e.preventDefault()
        this.$refs.searchInput?.focus()
      } else if (e.altKey && e.shiftKey && e.key.toUpperCase() === 'N') {
        e.preventDefault()
        this.$refs.btnAddNote?.click()
      }
    })

    document.addEventListener('touchstart', (e) => {
      this.touchstartX = e.changedTouches[0].screenX
      this.touchstartY = e.changedTouches[0].screenY
    }, { passive: true })

    document.addEventListener('touchend', (e) => {
      if (this.isLocked) return
      if (window.getSelection().toString()) return
      this.touchendX = e.changedTouches[0].screenX
      this.touchendY = e.changedTouches[0].screenY
      if (this.touchstartY - this.touchendY > 50 || this.touchendY - this.touchstartY > 50) return
      if (this.touchendX - this.touchstartX > 35) {
        this.openSidebar()
      } else if (this.touchstartX - this.touchendX > 35) {
        this.closeSidebar()
      }
    }, { passive: true })

    this.onLine = navigator.onLine

    this._onlineHandler = () => {
      this.onLine = true
      this.handleOnline()
    }

    this._offlineHandler = () => {
      this.onLine = false
    }

    window.addEventListener('online', this._onlineHandler)
    window.addEventListener('offline', this._offlineHandler)

    if (this.onLine) {
      await this.handleOnline()
    }
  },
  beforeUnmount() {
    window.removeEventListener('online', this._onlineHandler)
    window.removeEventListener('offline', this._offlineHandler)
  },
  methods: {
    async handleOnline() {
      await this.getLockApp()
      if (this.isLocked) return

      await this.isUserAuthenticated()

      if (this.isAuthenticated) {
        await this.getCloudNotes()
      } else {
        await this.getLocalNotes()
      }
    },
    arrayBufferToBase64(buffer) {
      const bytes = new Uint8Array(buffer)
      const CHUNK = 0x8000
      let binary = ''
      for (let i = 0; i < bytes.length; i += CHUNK) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
      }
      return btoa(binary)
    },
    base64ToArrayBuffer(base64) {
      const binaryString = atob(base64)
      return Uint8Array.from(binaryString, c => c.charCodeAt(0)).buffer
    },
    getNoteById(id) {
      return this.allUserDecryptedNotes.find(n => n.id === id)
    },
    formatDate(date) {
      return new Date(date).toLocaleString(undefined, DATE_OPTIONS)
    },
    async getLockApp() {
      try {
        const lockApp = localStorage.getItem('lock-app') === 'true'
        this.fingerprintEnabled = lockApp
        this.isLocked = lockApp
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async toggleLockApp() {
      if (this.isLocked) {
        this.fingerprintEnabled = !this.fingerprintEnabled
        return
      }

      const success = this.fingerprintEnabled
        ? await this.createFingerprint()
        : await this.verifyFingerprint()

      if (!success) {
        this.fingerprintEnabled = !this.fingerprintEnabled
        return
      }

      localStorage.setItem('lock-app', String(this.fingerprintEnabled))
    },
    async unlockApp() {
      const success = await this.verifyFingerprint()
      if (!success) return

      this.isLocked = false

      const lockApp = localStorage.getItem('lock-app') === 'true'
      this.fingerprintEnabled = lockApp

      await this.isUserAuthenticated()

      if (this.isAuthenticated) {
        await this.getCloudNotes()
      } else {
        await this.getLocalNotes()
      }
    },
    async verifyFingerprint() {
      const credId = localStorage.getItem('webauth-cred-id')
      if (!credId) return false

      try {
        await navigator.credentials.get({
          publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            allowCredentials: [{
              id: this.base64ToArrayBuffer(credId),
              type: 'public-key',
            }],
            userVerification: 'required',
            timeout: 60000,
          },
        })
        return true
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
        return false
      }
    },
    async createFingerprint() {
      try {
        const challenge = crypto.getRandomValues(new Uint8Array(32))
        const userId = crypto.getRandomValues(new Uint8Array(16))
        const credential = await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: 'Notida' },
            user: {
              id: userId,
              name: this.username || 'local-user',
              displayName: this.username || 'Local User',
            },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'required',
            },
            timeout: 60000,
            attestation: 'none',
          },
        })

        localStorage.setItem(
          'webauth-cred-id',
          this.arrayBufferToBase64(credential.rawId)
        )

        this.fingerprintEnabled = true
        this.isLocked = false
        return true
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
        return false
      }
    },
    async createAccount() {
      if (this.isLocked) return
      const name = document.querySelector('#name-create').value.trim()
      const psswd = document.querySelector('#psswd-create').value
      const psswdV = document.querySelector('#psswd-create-valid').value
      if (!name || !psswd || !psswdV || name.length < 3 || name.length > 30 || psswd.length < 8 || psswd.length > 64) return
      if (!/^[\p{L} -]+$/u.test(name.normalize('NFKC'))) {
        this.showError('Name can only contain letters, spaces and accents')
        return
      }
      if (psswd !== psswdV) {
        this.showError('Passwords do not match')
        return
      }
      if (name === psswd) {
        this.showError('Username and password cannot be the same')
        return
      }

      try {
        const { authToken, wrappedDek } = await createAccountKeys(name, psswd)
        const res = await fetch('/api/create-account/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nameCreate: name, psswdCreate: authToken, wrappedDek })
        })
        if (!res.ok) {
          this.showError('Username already taken')
          return
        }
        this.showCreateAccountModal = false
        this.showSuccess('Account successfully created! You can now log in')
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      } finally {
        document.querySelector('#psswd-create').value = ''
        document.querySelector('#psswd-create-valid').value = ''
      }
    },
    async loginUser() {
      if (this.isLoginLoading) return

      const nameLogin = document.querySelector('#name-login').value.trim()
      const psswdLogin = document.querySelector('#psswd-login').value

      if (nameLogin.length < 3 || nameLogin.length > 30 ||
        psswdLogin.length < 8 || psswdLogin.length > 64) return

      if (!/^[\p{L} -]+$/u.test(nameLogin.normalize('NFKC'))) {
        this.showError('Name can only contain letters, spaces and accents')
        return
      }

      this.isLoginLoading = true
      let cooldown = false

      try {
        const { authToken, kek } = await deriveKeys(nameLogin, psswdLogin)
        const totp = document.querySelector('#totp-login')?.value.trim() || undefined

        const res = await fetch('/api/login/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ nameLogin, psswdLogin: authToken, totp })
        })

        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          if (data.totpRequired) {
            this.totpRequired = true
            this.showError(data.message ?? 'Enter your 2FA code')
            this.$nextTick(() => {
              document.querySelector('#totp-login')?.focus()
            })
            return
          }
          document.querySelector('#psswd-login').value = ''
          this.showError(res.status === 429 ? 'Too many attempts' : 'Invalid credentials')
          cooldown = true
          setTimeout(() => { this.isLoginLoading = false }, 10000)
          return
        }

        const { wrappedDek } = await res.json()
        await unlockDek(kek, wrappedDek)
        window.location.reload()
      } catch {
        this.showError('Network error, please try again')
      } finally {
        if (!cooldown) this.isLoginLoading = false
      }
    },
    async fetchLogout() {
      try {
        const res = await fetch('/api/logout/', {
          method: 'POST',
          headers: {
            'x-csrf-token': this.csrfToken
          }
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        await clearDek()
        window.location.reload()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async fetchLogoutAll() {
      try {
        const res = await fetch('/api/logout-all/', {
          method: 'POST',
          headers: {
            'x-csrf-token': this.csrfToken
          }
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        await clearDek()
        window.location.reload()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async updatePassword() {
      if (this.isLocked) return
      const a = document.querySelector('#old-psswd').value
      const e = document.querySelector('#new-psswd').value
      const t = document.querySelector('#new-psswd-valid').value
      if (!a || !e || !t || e.length < 8 || e.length > 64) return
      if (e !== t) {
        this.showError('Passwords do not match')
        return
      }

      try {
        const body = await rewrapDek(this.username, a, e, this.wrappedDek)
        const res = await fetch('/api/update-password/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: JSON.stringify(body)
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        await clearDek()
        window.location.reload()
      } catch {
        this.showError('Wrong password')
      } finally {
        document.querySelector('#old-psswd').value = ''
        document.querySelector('#new-psswd').value = ''
        document.querySelector('#new-psswd-valid').value = ''
      }
    },
    async deleteAccount() {
      if (this.isLocked) return
      const psswd = document.querySelector('#delete-psswd').value
      if (!psswd || psswd.length < 8 || psswd.length > 64) return
      try {
        const { authToken } = await deriveKeys(this.username, psswd)
        const res = await fetch('/api/delete-account/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: JSON.stringify({ psswd: authToken })
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        await clearDek()
        window.location.reload()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      } finally {
        document.querySelector('#delete-psswd').value = ''
      }
    },
    async isUserAuthenticated() {
      try {
        const res = await fetch('/api/whoami/', {
          method: 'GET'
        })

        let data = null

        try {
          data = await res.json()
        } catch {
          return
        }

        if (!res.ok) {
          if (res.status === 403) await clearDek()
          if (data.message) this.showError(data.message)
          return
        }

        this.isAuthenticated = data.isAuthenticated
        this.csrfToken = data.csrfToken
      } catch {
        this.showError('Internal server error')
      } finally {
        this.isAuthenticatedResponse = true
      }
    },
    async totpPost(url, body) {
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': this.csrfToken },
        body: body ? JSON.stringify(body) : undefined
      })
    },
    async startTotpSetup() {
      try {
        const res = await this.totpPost('/api/2fa/setup/')
        if (!res.ok) return this.showError(`An error occurred - ${res.status}`)
        const { qr, secret } = await res.json()
        this.totpQr = qr
        this.totpSecret = secret
      } catch (err) { this.showError(`An error occurred - ${err}`) }
    },
    async enableTotp() {
      const code = document.querySelector('#totp-enable').value.trim()
      try {
        const res = await this.totpPost('/api/2fa/enable/', { code })
        if (!res.ok) return this.showError('Invalid code')
        this.totpEnabled = true
        this.totpQr = ''
        this.totpSecret = ''
        this.showSuccess('2FA enabled')
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async disableTotp() {
      const psswd = document.querySelector('#totp-disable-psswd').value
      try {
        const { authToken } = await deriveKeys(this.username, psswd)
        const res = await this.totpPost('/api/2fa/disable/', { psswd: authToken })
        if (!res.ok) return this.showError('Wrong password')
        this.totpEnabled = false
        this.showSuccess('2FA disabled')
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      } finally {
        document.querySelector('#totp-disable-psswd').value = ''
      }
    },
    async noteActions(note, action) {
      if (action === 'edit-note') {
        return this.openUpdateNoteModal(
          note.id,
          note.title,
          note.content,
          note.color,
          note.hidden,
          note.category ?? '',
          note.reminder ?? ''
        )
      }
      if (action === 'pin-note') {
        return this.isAuthenticated
          ? this.pinCloudNote(note.id)
          : this.pinLocalNote(note.id)
      }
      if (action === 'copy-note') return this.copy(note.content)
      if (action === 'delete-note') return this.openDeleteNoteModal(note.id)
      if (action === 'share-note') return this.shareNote(note)
      if (action === 'historic-note') return this.openNoteHistoricModal(note.id, note.content, note.historic)
    },
    async normalizeNote(row) {
      const {
        id, title, content, color, date,
        hidden, category, pinned, link, reminder, historic, shareKey
      } = row

      if (!id || !title || !color || !date) return null

      const crypt = this.isAuthenticated ? cloudNotes : localNotes

      let deTitle = ''
      let deContent = ''
      let deHistoric = ''

      if (title) {
        try {
          deTitle = await crypt.decrypt(title, id, 'title')
        } catch {
          deTitle = '⚠ Unable to decrypt title'
        }
      }

      if (content) {
        try {
          deContent = await crypt.decrypt(content, id, 'content')
        } catch {
          deContent = '⚠ Unable to decrypt content'
        }
      }

      if (historic) {
        try {
          deHistoric = await crypt.decrypt(historic, id, 'content')
        } catch {
          deHistoric = '⚠ Unable to decrypt history'
        }
      }

      let contentHtml = null

      if (!hidden && deContent && !deContent.startsWith('⚠')) {
        try {
          contentHtml = DOMPurify.sanitize(
            marked.parse(deContent),
            PURIFY_CONFIG
          )
        } catch {
          this.showError(`Markdown/LaTeX error for note ${deTitle}`)
        }
      }

      return {
        id,
        title: deTitle,
        contentHtml,
        content: deContent,
        color,
        date,
        hidden,
        category,
        pinned,
        link,
        reminder,
        historic: deHistoric,
        shareKey
      }
    },
    async getLocalNotes() {
      if (this.isLocked) return

      try {
        this.getNotesResponse = true
        this.currentNoteId = null
        this.allUserDecryptedNotes = []
        this.allCategories = new Set()

        this.allUserRawLocalNotes = JSON.parse(localStorage.getItem('local-notes')) || []

        if (this.allUserRawLocalNotes.length === 0) return

        this.allCategories = new Set(this.allUserRawLocalNotes.map(n => n.category).filter(Boolean))

        const normalized = await Promise.all(
          this.allUserRawLocalNotes.map(n => this.normalizeNote(n))
        )

        this.allUserDecryptedNotes = normalized.filter(Boolean)

        this.allUserDecryptedNotes.sort((a, b) => {
          if (a.pinned === 1 && b.pinned === 0) return -1
          if (a.pinned === 0 && b.pinned === 1) return 1

          switch (this.sortOption) {
            case '1': return b.date.localeCompare(a.date)
            case '2': return a.date.localeCompare(b.date)
            case '3':
              return (a.title).localeCompare(b.title)
            case '4':
              return (b.title).localeCompare(a.title)
            default: break
          }
        })
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      } finally {
        this.getNotesResponse = false
      }
    },
    async addLocalNote() {
      try {
        if (this.isLocked) return
        const noteId = this.currentNoteId
        const title = this.noteTitle.trim()
        const content = this.noteContent.trim()
        const color = this.selectedColor || 'bg-default'
        const date = new Date().toISOString().slice(0, 19).replace('T', ' ')
        const hidden = this.hiddenNote ? 1 : 0
        const category = this.selectedCategory.trim() || null
        const reminder = this.reminderNote || null

        if (this.isNoteUpdate && !noteId) return
        else if (!this.isNoteUpdate && noteId) return

        if (!title || title.length > 30 || content.length > this.maxNoteContentLength) {
          this.showError(`Maximum content length is ${this.maxNoteContentLength} characters.`)
          return
        }
        if (!this.allColors.includes(color)) return
        if (reminder && !new Date(reminder).getTime()) return

        const id = this.isNoteUpdate ? noteId : crypto.randomUUID()
        const encryptedTitle = await localNotes.encrypt(title, id, 'title')
        const encryptedContent = await localNotes.encrypt(content, id, 'content')

        if (this.isNoteUpdate) {
          const raw = this.allUserRawLocalNotes.find(n => n.id === noteId)
          if (!raw) return
          Object.assign(raw, {
            title: encryptedTitle,
            content: encryptedContent,
            color, date, hidden, category, reminder
          })
        } else {
          this.allUserRawLocalNotes.push({
            id,
            title: encryptedTitle,
            content: encryptedContent,
            color, date, hidden, category, reminder,
            pinned: 0
          })
        }
        localStorage.setItem('local-notes', JSON.stringify(this.allUserRawLocalNotes))
        this.showAddNoteModal = false
        await this.getLocalNotes()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async pinLocalNote(noteId) {
      const raw = this.allUserRawLocalNotes.find(n => n.id === noteId)
      if (!raw) return
      raw.pinned = raw.pinned ? 0 : 1
      localStorage.setItem('local-notes', JSON.stringify(this.allUserRawLocalNotes))
      await this.getLocalNotes()
    },
    async deleteLocalNote() {
      const i = this.allUserRawLocalNotes.findIndex(n => n.id === this.currentNoteId)
      if (i === -1) return
      this.allUserRawLocalNotes.splice(i, 1)
      localStorage.setItem('local-notes', JSON.stringify(this.allUserRawLocalNotes))
      await this.getLocalNotes()
      this.showDeleteNoteModal = false
    },
    async getCloudNotes() {
      if (this.isLocked) return

      this.currentNoteId = null

      try {
        if (!(await hasDek())) {
          this.showError('Encryption key missing, please log in again')
          await this.fetchLogout()
          return
        }

        const res = await fetch('/api/get-notes/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
        })

        if (!res.ok) throw new Error(`An error occurred - ${res.status}`)

        const response = await res.json()

        this.wrappedDek = response.wrappedDek
        this.username = response.name
        this.maxNotesPerUser = response.maxNotesPerUser
        this.maxNoteContentLength = response.maxNoteContentLength
        this.allUserSessions = response.allUserSessions
        this.allUserDecryptedNotes = response.notes
        this.lastLoginDate = this.formatDate(response.lastLogin)
        this.totpEnabled = response.totpEnabled

        if (this.allUserDecryptedNotes.length === 0) return

        this.allCategories = new Set(this.allUserDecryptedNotes.map(n => n.category).filter(Boolean))

        const normalized = await Promise.all(
          this.allUserDecryptedNotes.map(n => this.normalizeNote(n))
        )

        this.allUserDecryptedNotes = normalized.filter(Boolean)

        this.allUserDecryptedNotes.sort((a, b) => {
          if (a.pinned === 1 && b.pinned === 0) return -1
          if (a.pinned === 0 && b.pinned === 1) return 1

          switch (this.sortOption) {
            case '1': return b.date.localeCompare(a.date)
            case '2': return a.date.localeCompare(b.date)
            case '3':
              return (a.title).localeCompare(b.title)
            case '4':
              return (b.title).localeCompare(a.title)
            default: break
          }
        })
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async addCloudNote() {
      try {
        if (!this.isNoteUpdate && this.allUserDecryptedNotes.length >= this.maxNotesPerUser) {
          this.showError('You have reached the maximum storage capacity')
          return
        }
        if (this.isAddingCloudNote) return
        const noteId = this.currentNoteId
        const title = this.noteTitle.trim()
        const content = this.noteContent.trim()
        const color = this.selectedColor || 'bg-default'
        const hidden = this.hiddenNote ? 1 : 0
        const category = this.selectedCategory.trim() || null
        const reminder = this.reminderNote || null

        if (this.isNoteUpdate && !noteId) return
        else if (!this.isNoteUpdate && noteId) return

        if (!title || title.length > 30 || content.length > this.maxNoteContentLength) {
          this.showError(`Content max length is ${this.maxNoteContentLength} characters.`)
          return
        }
        if (!this.allColors.includes(color)) return
        if (reminder && Number.isNaN(new Date(reminder).getTime())) return

        this.isAddingCloudNote = true

        const id = this.isNoteUpdate ? noteId : crypto.randomUUID()
        const payload = {
          noteId: id,
          title: await cloudNotes.encrypt(title, id, 'title'),
          content: await cloudNotes.encrypt(content, id, 'content'),
          color,
          hidden,
          category,
          reminder
        }

        if (this.isNoteUpdate) {
          const existing = this.getNoteById(id)
          if (existing?.link && existing.shareKey) {
            Object.assign(payload, await reshare(id, existing.shareKey, title, content))
          }
        }

        const url = this.isNoteUpdate ? '/api/update-note/' : '/api/add-note/'
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: JSON.stringify(payload)
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        this.showAddNoteModal = false
        await this.getCloudNotes()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      } finally {
        this.isAddingCloudNote = false
      }
    },
    async pinCloudNote(noteId) {
      if (!noteId) return
      try {
        const data = JSON.stringify({ noteId })
        const res = await fetch('/api/pin-note/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: data
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        await this.getCloudNotes()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async deleteCloudNote() {
      const noteId = this.currentNoteId
      if (!noteId) return
      await this.fetchDeleteNote(noteId)
      this.showDeleteNoteModal = false
    },
    async fetchDeleteNote(noteId) {
      if (!noteId) return
      try {
        const data = JSON.stringify({ noteId })
        const res = await fetch('/api/delete-note/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: data
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        await this.getCloudNotes()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async revealSharedNote(event) {
      if (event && !event.isTrusted) return
      if (this.sharedNoteLoading || this.sharedNoteRevealed) return
      if (this.sharedNeedsPassword && !this.sharedPassword) {
        this.showError('Password required')
        return
      }

      this.sharedNoteLoading = true
      try {
        if (!this._sharedPayload) {
          const res = await fetch('/api/get-shared-note/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ noteLink: this.noteLinkInUrl })
          })

          if (!res.ok) {
            this.sharedNote = { title: 'Note not found or expired' }
            this.sharedNoteRevealed = true
            return
          }
          this._sharedPayload = await res.json()
        }

        const { date, reminder, oneTimeAccess, ...encrypted } = this._sharedPayload

        let title
        let content
        try {
          ({ title, content } = await decryptShared(
            this.shareFragment, encrypted.title, encrypted.content, this.sharedPassword
          ))
        } catch {
          if (this.sharedNeedsPassword) {
            this.sharedPassword = ''
            this.showError('Wrong password')
            return
          }
          this.sharedNote = { title: 'Wrong public link' }
          this.sharedNoteRevealed = true
          return
        }

        let contentHtml
        try {
          contentHtml = DOMPurify.sanitize(marked.parse(content), PURIFY_CONFIG)
        } catch {
          const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;')
          contentHtml = `<pre>${escaped}</pre>`
        }

        this.sharedNote = { title, contentHtml, date, reminder, oneTimeAccess }
        document.title = title
        this.sharedNoteRevealed = true
        this.sharedPassword = ''
        this._sharedPayload = null
      } catch {
        this.showError('Network error, please try again')
      } finally {
        this.sharedNoteLoading = false
      }
    },
    async shareNote(note) {
      if (!note?.id) return
      this.currentNoteId = note.id
      this.sharePassword = ''
      if (note.link) {
        try {
          this.noteShareFragment = await recoverShareFragment(note.id, note.shareKey)
        } catch (err) {
          this.showError(`An error occurred - ${err}`)
          return
        }
        this.noteLink = note.link
        this.showPublicNoteModal = true
      } else {
        this.showPrivateNoteModal = true
      }
    },
    async privateNote() {
      const noteId = this.currentNoteId
      if (!noteId) return
      try {
        const data = JSON.stringify({ noteId })
        const res = await fetch('/api/private-note/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: data
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        this.showPublicNoteModal = false
        await this.getCloudNotes()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      }
    },
    async publicNote() {
      const noteId = this.currentNoteId
      const oneTimeAccess = this.oneTimeAccessNote ? 1 : 0
      const note = this.getNoteById(noteId)
      if (!noteId || !note) return
      if (this.sharePassword && this.sharePassword.length < 8) {
        this.showError('Password: 8 characters minimum')
        return
      }
      try {
        const share = await newShare(noteId, note.title, note.content, this.sharePassword)
        const res = await fetch('/api/public-note/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: JSON.stringify({ noteId, oneTimeAccess, ...share })
        })
        if (!res.ok) {
          this.showError(`An error occurred - ${res.status}`)
          return
        }
        this.showPrivateNoteModal = false
        await this.getCloudNotes()
      } catch (err) {
        this.showError(`An error occurred - ${err}`)
      } finally {
        this.sharePassword = ''
      }
    },
    copySharedNoteLink() {
      const url = new URL(`./?link=${encodeURIComponent(this.noteLink)}`, window.location.href)
      url.hash = this.noteShareFragment
      navigator.clipboard.writeText(url.href)
      this.showSuccess('Content copied to clipboard')
    },
    openSidebar() {
      if (this.isLocked) return
      this.$refs.sidebar?.classList.add('show')
    },
    closeSidebar() {
      this.$refs.sidebar?.classList.remove('show')
    },
    openLoginModal() {
      this.totpRequired = false
      this.showLoginModal = true
      this.$nextTick(() => {
        document.querySelector('#name-login')?.focus()
      })
    },
    openCreateAccountModal() {
      this.showLoginModal = false
      this.showCreateAccountModal = true
      this.$nextTick(() => {
        document.querySelector('#name-create')?.focus()
      })
    },
    openDeleteNoteModal(noteId) {
      this.showDeleteNoteModal = true
      this.currentNoteId = noteId
    },
    openAddNoteModal() {
      this.showAddNoteModal = true
      this.isNoteUpdate = false
      this.noteContent = ''
      this.isNoteUpdate = false
      this.currentNoteId = null
      this.noteTitle = ''
      this.hiddenNote = false
      this.selectedColor = 'bg-default'
      this.selectedCategory = ''
      this.reminderNote = ''
      this.$nextTick(() => {
        document.querySelector('#note-title')?.focus()
      })
    },
    openNoteHistoricModal(noteId, currentContent, historicContent) {
      if (!noteId || !historicContent) return

      const diff = diffWords(historicContent, currentContent)
      const container = document.querySelector('#note-historic-content')
      container.replaceChildren()

      diff.forEach(part => {
        const node = document.createElement('span')
        node.textContent = part.value

        if (part.added) {
          node.classList.add('diff-added')
        } else if (part.removed) {
          node.classList.add('diff-removed')
        }
        container.appendChild(node)
      })
      this.showNoteHistoricModal = true
    },
    async openUpdateNoteModal(noteId, title, content, color, hidden, category, reminder) {
      if (hidden && this.fingerprintEnabled) {
        const res = await this.verifyFingerprint()
        if (!res) return
      }

      if (this.isAuthenticated) {
        const noteLastUpdate = await fetch('/api/get-note-date/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': this.csrfToken
          },
          body: JSON.stringify({ noteId })
        })

        if (!noteLastUpdate.ok) {
          this.showError(`An error occurred - ${noteLastUpdate.status}`)
          return
        }

        const data = await noteLastUpdate.json()

        if (new Date(data.date) > new Date(this.getNoteById(noteId)?.date)) {
          this.showError('This note has been updated from another session and is not up to date!')
        }
      }

      this.isNoteUpdate = true
      this.showAddNoteModal = true

      this.noteContent = content
      this.currentNoteId = noteId
      this.noteTitle = title
      this.hiddenNote = Boolean(Number(hidden))
      this.selectedColor = color || 'bg-default'
      this.selectedCategory = category || ''
      this.reminderNote = reminder
    },
    clearNoteContent() {
      this.noteContent = ''
    },
    showSuccess(message) {
      if (this.timeoutNotification) clearTimeout(this.timeoutNotification)
      const notification = document.querySelector('#success-notification')
      notification.textContent = message
      notification.classList.remove('d-none')
      this.timeoutNotification = setTimeout(() => {
        notification.classList.add('d-none')
      }, 4000)
    },
    showError(message) {
      if (this.timeoutNotification) clearTimeout(this.timeoutNotification)
      const notification = document.querySelector('#error-notification')
      notification.textContent = message
      notification.classList.remove('d-none')
      this.timeoutNotification = setTimeout(() => {
        notification.classList.add('d-none')
      }, 4000)
    },
    selectColor(color) {
      this.selectedColor = color
    },
    toggleCategory(category) {
      if (this.selectedCategory === category) {
        this.$nextTick(() => {
          this.selectedCategory = ''
        })
      }
    },
    createCategory() {
      const categoryName = this.newCategory.trim()
      if (!categoryName) return
      this.allCategories.add(categoryName)
      this.newCategory = ''
      this.selectedCategory = categoryName
    },
    toggleFullscreen(noteId, event) {
      if (
        !noteId ||
        event.target.closest('a') ||
        event.target.closest('.bottom-note-actions') ||
        window.getSelection().toString()
      ) return
      if (this.fullscreenNoteId === noteId) {
        this.fullscreenNoteId = null
        document.querySelectorAll('.note .note-content').forEach(el => {
          el.scrollTop = 0
        })
      } else {
        this.fullscreenNoteId = noteId
      }
      this.closeSidebar()
    },
    copy(content) {
      navigator.clipboard.writeText(content)
      this.showSuccess('Content copied to clipboard')
    },
    toggleSpellcheck() {
      localStorage.setItem('spellcheck', this.isSpellcheck ? 'true' : 'false')
    },
    normalize(str) {
      return (str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    },
    highlightMatches() {
      this.$nextTick(() => {
        const targets = document.querySelectorAll(SEARCH_TARGETS)
        const instance = new Mark(targets)

        instance.unmark({
          done: () => {
            this.searchIndex = 0
            this.searchTotal = 0

            const term = this.searchValue.trim()
            if (!term || term.length < 2) return

            instance.mark(term, {
              accuracy: 'partially',
              separateWordSearch: false,
              done: () => {
                this.searchTotal = document.querySelectorAll(SEARCH_MARKS).length
                this.setCurrentMatch(0, true, 'auto')
              }
            })
          }
        })
      })
    },
    setCurrentMatch(index, scroll = true, behavior = 'smooth') {
      const marks = document.querySelectorAll(SEARCH_MARKS)
      marks.forEach(m => m.classList.remove('current-match'))
      const current = marks[index]
      if (!current) return
      current.classList.add('current-match')
      if (scroll) current.scrollIntoView({ block: 'center', behavior })
    },
    gotoMatch(direction) {
      const total = document.querySelectorAll(SEARCH_MARKS).length
      if (!total) return
      this.searchTotal = total
      this.searchIndex = (this.searchIndex + direction + total) % total
      this.setCurrentMatch(this.searchIndex)
    },
    scrollToFirstMatch(noteEl) {
      const firstMark = noteEl.querySelector('mark')
      if (firstMark) {
        firstMark.scrollIntoView({ block: 'nearest' })
      }
    },
    resetTheme() {
      this.$refs.IroJs.resetTheme()
    },
    downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
    async exportNotes(format = 'md') {
      if (this.isLocked) return

      const hasHidden = this.allUserDecryptedNotes.some(n => n.hidden)
      if (hasHidden && this.fingerprintEnabled) {
        const ok = await this.verifyFingerprint()
        if (!ok) return
      }

      const notes = this.allUserDecryptedNotes
      if (!notes.length) {
        this.showError('No notes to export')
        return
      }

      const stamp = new Date().toISOString().slice(0, 10)

      if (format === 'json') {
        const data = notes.map(n => ({
          id: n.id,
          title: n.title,
          content: n.content,
          color: n.color,
          date: n.date,
          hidden: n.hidden,
          category: n.category,
          pinned: n.pinned,
          reminder: n.reminder
        }))
        this.downloadFile(
          `notida-export-${stamp}.json`,
          JSON.stringify(data, null, 2),
          'application/json'
        )
      } else {
        const md = notes.map(n => {
          const meta = [
            n.category ? `Category: ${n.category}` : null,
            n.reminder ? `Reminder: ${n.reminder}` : null,
            `Date: ${n.date}`
          ].filter(Boolean).join(', ')
          return `# ${n.title}\n\n*${meta}*\n\n${n.content}\n`
        }).join('\n---\n\n')
        this.downloadFile(`notida-export-${stamp}.md`, md, 'text/markdown')
      }

      this.showSuccess('Notes exported')
    },
  }
}
</script>
