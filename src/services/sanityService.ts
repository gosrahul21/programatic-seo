import { createClient } from '@sanity/client';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Service to interact with the Sanity API.
 * The API key and Project ID will need to be provided here or via environment variables.
 */

export function getSanityClient(projectId: string) {
  if (!projectId) throw new Error("Sanity Project ID is strictly required to publish.");
  return createClient({
    projectId: projectId, 
    dataset: process.env.SANITY_DATASET || 'production', 
    useCdn: false, 
    apiVersion: '2024-01-01', 
    token: process.env.SANITY_API_TOKEN || 'YOUR_API_KEY_HERE',
  });
}

export interface BlogPostPayload {
  title: string;
  slug?: {
    _type: 'slug';
    current: string;
  };
  domainName?: {
    _type: 'reference';
    _ref: string; // The ID of the Domain document
  };
  category?: 'blog' | 'news';
  tags?: Array<{
    _type: 'reference';
    _ref: string;
  }> | string[]; // Tags could be an array of strings or references depending on your schema
  metaData?: {
    metaTitle?: string;
    metaDescription?: string;
    // Add other SEO/meta fields as defined in your schema
  };
  content?: string | any[]; // Usually portable text (any[]) or HTML string
  [key: string]: any; // Allow for other dynamic fields
}

/**
 * Creates a new blog post in Sanity.
 * 
 * @param data - The blog post data conforming to your Sanity schema
 * @returns The created document response from Sanity
 */
export async function createBlogPost(data: BlogPostPayload, sanityProjectId: string) {
  try {
    const documentToCreate = {
      _type: 'post', 
      ...data,
    };

    const client = getSanityClient(sanityProjectId);
    const response = await client.create(documentToCreate);
    console.log(`Successfully created blog post with document ID: ${response._id}`);

    return response;
  } catch (error) {
    console.error('Failed to create blog post in Sanity:', error);
    throw error;
  }
}
export async function getProjectData(documentId: string, sanityProjectId: string) {
  try {
    const client = getSanityClient(sanityProjectId);
    const data = await client.fetch(`*[_id == $id][0]`, { id: documentId });
    return data;
  } catch (error) {
    console.error(`Failed to fetch project data for ID: ${documentId}`, error);
    throw error;
  }
}

/**
 * Uploads an image buffer to Sanity Assets.
 * @param buffer - The image buffer to upload
 * @param filename - The filename to save it as
 * @returns The Sanity asset document
 */
export async function uploadImage(buffer: Buffer, filename: string, sanityProjectId: string) {
  try {
    const client = getSanityClient(sanityProjectId);
    const asset = await client.assets.upload('image', buffer, {
      filename: filename
    });
    return asset;
  } catch (error) {
    console.error('Failed to upload image to Sanity:', error);
    throw error;
  }
}
