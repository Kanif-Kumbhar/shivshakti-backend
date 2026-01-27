import supabase from '../config/supabase.config';
import { v4 as uuidv4 } from 'uuid';
import sharp from 'sharp';

export class FileUploadUtil {
  /**
   * Upload file to Supabase Storage
   */
  static async uploadToStorage(
    file: Buffer,
    fileName: string,
    userId: string,
    grievanceId: string,
    mimeType: string
  ): Promise<string> {
    try {
      // Generate unique filename
      const fileExt = fileName.split('.').pop();
      const uniqueName = `${Date.now()}_${uuidv4()}.${fileExt}`;
      const filePath = `${userId}/${grievanceId}/${uniqueName}`;

      // Optimize image if it's an image
      let fileBuffer = file;
      if (mimeType.startsWith('image/')) {
        fileBuffer = await sharp(file)
          .resize(1920, 1080, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 85 })
          .toBuffer();
      }

      // Upload to Supabase Storage
      const { data, error } = await supabase.storage
        .from('grievance-attachments')
        .upload(filePath, fileBuffer, {
          contentType: mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (error) throw error;

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('grievance-attachments')
        .getPublicUrl(filePath);

      return publicUrlData.publicUrl;
    } catch (error: any) {
      throw new Error(`File upload failed: ${error.message}`);
    }
  }

  /**
   * Delete file from storage
   */
  static async deleteFromStorage(fileUrl: string): Promise<void> {
    try {
      // Extract path from URL
      const url = new URL(fileUrl);
      const pathParts = url.pathname.split('/grievance-attachments/');
      if (pathParts.length < 2) throw new Error('Invalid file URL');

      const filePath = pathParts[1];

      const { error } = await supabase.storage.from('grievance-attachments').remove([filePath]);

      if (error) throw error;
    } catch (error: any) {
      console.error('Delete file error:', error.message);
    }
  }

  /**
   * Delete all files in a folder (e.g., when deleting grievance)
   */
  static async deleteFolder(userId: string, grievanceId: string): Promise<void> {
    try {
      const folderPath = `${userId}/${grievanceId}`;

      const { data: files, error: listError } = await supabase.storage
        .from('grievance-attachments')
        .list(folderPath);

      if (listError) throw listError;
      if (!files || files.length === 0) return;

      const filePaths = files.map((file) => `${folderPath}/${file.name}`);

      const { error: deleteError } = await supabase.storage
        .from('grievance-attachments')
        .remove(filePaths);

      if (deleteError) throw deleteError;
    } catch (error: any) {
      console.error('Delete folder error:', error.message);
    }
  }
}