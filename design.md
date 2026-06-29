# Allboard Design and Spec Doc

## Allboard
Allboard is an app allowing a user to paste anything from their clipboard into a temporary context window like a board. Boards can include multiple pastes, a paste of an image, text or gifs, links and anything that could otherwise be graphically displayed should show up against a neutral background. Boards can hold just the image, gif, link or object, but files can be just saved to temp context.

Essentially the goal is that if I copy an image I want to be able to paste it into this app and then have basic features like zoom and crop as well as highling with circles I can resize or squares in various colors. But the goal is really just easy paste this here, fetch it later, save a paste if need be (multiple context objects like text and images) or just save the actual text or image to a file. The app should be able to handle multiple boards and allow the user to switch between them easily. Each board should have a unique identifier and the ability to name or label it for easy reference. Boards should be exportable to common formats like PDF or image files or a unified board file allowing for easy sharing and backup. The app should also support basic editing features like resizing, cropping, and annotating the pasted content.

Ensure the board works offline and can be used without an internet connection. The app should also have a search feature to quickly find specific boards or content within boards using an easy search bar. Allow the search to use the built in search or everything if detected. Additionally, the app should have a user-friendly interface with intuitive controls for pasting, editing, and managing boards.

The board GUI should be canvas-like and allow for freeform placement of pasted content. Users should be able to drag and drop items, resize them, and arrange them as they see fit. The app should also support keyboard shortcuts for common actions like pasting, saving, and switching between boards.

## Design Considerations

- The app should be designed with a focus on simplicity and ease of use, ensuring that users can quickly and efficiently manage their boards without unnecessary complexity.
- Using an inner DB or local storage to save the boards and their content, ensuring that data is preserved even when the app is closed or the device is restarted.
- The app should be responsive and work well on various screen sizes, including desktops, tablets, and mobile devices.
- The app should be designed with accessibility in mind, ensuring that it can be used by individuals with disabilities, including support for screen readers and keyboard navigation.
- The app should be highly optimized, potentially written in a language like Rust or C++ for performance, especially when handling large images or multiple boards.
- The app should be designed with security in mind, ensuring that user data is protected and that the app does not introduce vulnerabilities or risks to the user's device or data.
