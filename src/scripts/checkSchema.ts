import { sanityClient } from '../services/sanityService.js';

async function check() {
  try {
    // Fetch a single existing post that has an image, or just any post to see its fields.
    const post = await sanityClient.fetch('*[_type == "post"][0...5]');
    if (post && post.length > 0) {
      console.log('Fields available on a post:');
      console.log(Object.keys(post[0]));
      const postWithImage = post.find(p => Object.keys(p).some(k => k.toLowerCase().includes('image')));
      if (postWithImage) {
         console.log('Found an image field in one of the posts!');
         console.log('Image keys:', Object.keys(postWithImage).filter(k => k.toLowerCase().includes('image')));
      } else {
         console.log('No image fields found in the first 5 posts.');
      }
    }
  } catch (e) {
    console.error(e);
  }
}

check();
